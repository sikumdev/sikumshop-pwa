// =====================================================================
// Edge Function: confirm-payment
// 결제 "승인" 단계를 처리하는 작은 서버 코드.
//
// 왜 필요한가?
//   토스 결제창에서 손님이 결제하기를 눌러도 아직 돈이 빠져나가지 않는다.
//   우리 쪽에서 시크릿 키로 "이 주문 확정해 주세요"(confirm)를 보내야 결제가 끝난다.
//   시크릿 키는 브라우저에 두면 안 되므로, 이 함수 안에서만 사용한다.
//
// 필요한 환경변수 (Supabase → Edge Functions → Secrets)
//   TOSS_SECRET_KEY            : 토스 시크릿 키 (직접 등록)
//   SUPABASE_URL               : 자동 제공
//   SUPABASE_SERVICE_ROLE_KEY  : 자동 제공 (RLS 를 우회해 주문 상태를 바꿀 수 있는 관리자 키)
// =====================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ message: "POST only" }, 405);

  const secretKey = Deno.env.get("TOSS_SECRET_KEY");
  if (!secretKey) return json({ message: "서버에 TOSS_SECRET_KEY 가 설정되지 않았습니다." }, 500);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // 1) 누가 요청했는지 확인 (로그인 토큰 검사)
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ message: "로그인이 필요합니다." }, 401);
  const user = userData.user;

  // 2) 요청 값 확인
  let body: { paymentKey?: string; orderId?: string; amount?: number | string };
  try {
    body = await req.json();
  } catch {
    return json({ message: "잘못된 요청입니다." }, 400);
  }
  const paymentKey = body.paymentKey;
  const orderId = body.orderId;
  const amount = Number(body.amount);
  if (!paymentKey || !orderId || !Number.isFinite(amount)) {
    return json({ message: "paymentKey, orderId, amount 가 필요합니다." }, 400);
  }

  // 3) DB 에 저장된 주문과 비교 (본인 주문인지, 금액이 같은지)
  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();

  if (orderError || !order) return json({ message: "주문을 찾을 수 없습니다." }, 404);
  if (order.user_id !== user.id) return json({ message: "본인 주문만 결제할 수 있습니다." }, 403);

  // 새로고침 등으로 다시 호출된 경우: 이미 완료된 주문이면 그대로 돌려줌
  if (order.status === "paid") return json({ order });

  if (order.amount !== amount) {
    return json({ message: "결제 금액이 주문 금액과 다릅니다. 결제가 승인되지 않았습니다." }, 400);
  }

  // 4) 토스에 결제 승인 요청 (시크릿 키 사용)
  const tossRes = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(secretKey + ":"),
      "Content-Type": "application/json",
      // 같은 승인 요청이 두 번 가도 한 번만 처리되도록 하는 키
      "Idempotency-Key": order.id,
    },
    body: JSON.stringify({ paymentKey, orderId, amount }),
  });
  const toss = await tossRes.json();

  // 5) 결과를 DB 에 기록
  if (!tossRes.ok) {
    await admin
      .from("orders")
      .update({ status: "failed", fail_reason: `${toss.code}: ${toss.message}` })
      .eq("id", order.id)
      .eq("status", "pending");
    return json({ code: toss.code, message: toss.message ?? "결제 승인에 실패했습니다." }, 400);
  }

  const { data: updated, error: updateError } = await admin
    .from("orders")
    .update({
      status: "paid",
      payment_key: toss.paymentKey,
      method: toss.easyPay?.provider ? `${toss.method}(${toss.easyPay.provider})` : toss.method,
      receipt_url: toss.receipt?.url ?? null,
      approved_at: toss.approvedAt,
      fail_reason: null,
    })
    .eq("id", order.id)
    .select()
    .single();

  if (updateError) {
    // 결제는 승인됐지만 DB 기록에 실패한 경우 — 로그로 남겨 수동 확인
    console.error("DB update failed after Toss confirm", order.order_id, updateError);
    return json({ message: "결제는 완료되었으나 기록 중 오류가 발생했습니다. 관리자에게 문의하세요." }, 500);
  }

  return json({ order: updated });
});
