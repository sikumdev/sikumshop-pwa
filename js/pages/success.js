// 결제 성공 리다이렉트 페이지
// 토스가 ?paymentKey=...&orderId=...&amount=... 를 붙여서 이 페이지로 보내줌.
// 아직 "승인 전" 상태이므로, Edge Function 에 승인(confirm)을 요청해야 결제가 확정됨.
import { supabase } from "../supabase.js";
import { renderHeader, requireLogin, escapeHtml } from "../auth.js";
import { won, dateTime, isTestReceipt } from "../format.js";

renderHeader();
await requireLogin();

const result = document.getElementById("result");
const params = new URLSearchParams(location.search);
const paymentKey = params.get("paymentKey");
const orderId = params.get("orderId");
const amount = Number(params.get("amount"));

function renderFail(message) {
  result.innerHTML = `
    <div class="icon">⚠️</div>
    <h1>결제 승인에 실패했어요</h1>
    <p class="muted">${escapeHtml(message)}</p>
    <div class="actions" style="margin-top:24px">
      <a href="index.html" class="btn btn-ghost">쇼핑 계속하기</a>
      <a href="my-orders.html" class="btn">내 결제 내역</a>
    </div>`;
}

if (!paymentKey || !orderId || !amount) {
  renderFail("결제 정보가 올바르지 않습니다.");
} else {
  // supabase.functions.invoke 는 로그인 토큰을 자동으로 함께 보냄
  const { data, error } = await supabase.functions.invoke("confirm-payment", {
    body: { paymentKey, orderId, amount },
  });

  if (error) {
    let message = error.message;
    try {
      const body = await error.context.json(); // Edge Function 이 돌려준 에러 메시지
      message = body.message ?? message;
    } catch { /* 네트워크 오류 등 */ }
    renderFail(message);
  } else {
    const o = data.order;
    result.innerHTML = `
      <div class="icon">🎉</div>
      <h1>결제가 완료되었어요</h1>
      <dl>
        <dt>상품</dt><dd>${escapeHtml(o.product_name)} × ${o.quantity}</dd>
        <dt>결제금액</dt><dd>${won(o.amount)}</dd>
        <dt>결제수단</dt><dd>${escapeHtml(o.method ?? "-")}</dd>
        <dt>승인일시</dt><dd>${dateTime(o.approved_at)}</dd>
        <dt>주문번호</dt><dd style="font-size:12px">${escapeHtml(o.order_id)}</dd>
      </dl>
      <div class="actions">
        ${o.receipt_url && !isTestReceipt(o.receipt_url) ? `<a href="${escapeHtml(o.receipt_url)}" target="_blank" rel="noopener" class="btn btn-ghost">영수증</a>` : ""}
        <a href="my-orders.html" class="btn">내 결제 내역</a>
      </div>`;
  }
}
