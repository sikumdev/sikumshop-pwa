// 상품 상세 + 토스 결제위젯 페이지
import { supabase, publicSupabase } from "../supabase.js";
import { renderHeader, getUser, escapeHtml } from "../auth.js";
import { TOSS_CLIENT_KEY } from "../config.js";
import { won, loadError } from "../format.js";

renderHeader();

const container = document.getElementById("product");
const errorBox = document.getElementById("error");

function showError(text) {
  errorBox.textContent = text;
  errorBox.classList.remove("hidden");
}

const productId = Number(new URLSearchParams(location.search).get("id"));
const { data: product, error } = productId
  ? await publicSupabase.from("products").select("*").eq("id", productId).maybeSingle()
  : { data: null, error: null };

if (error || !product) {
  container.innerHTML = "";
  showError(error ? loadError("상품을", error) : "상품을 찾을 수 없습니다.");
  throw new Error("product not found");
}

document.title = `${product.name} | sikumshop`;
const user = await getUser();
const loginUrl = "login.html?next=" + encodeURIComponent(`product.html?id=${product.id}`);

container.innerHTML = `
  <img src="${escapeHtml(product.image_url ?? "")}" alt="${escapeHtml(product.name)}" />
  <div>
    <h1 style="margin-bottom:4px">${escapeHtml(product.name)}</h1>
    <p class="muted">${escapeHtml(product.description)}</p>
    <div class="price">${won(product.price)}</div>
    <div class="qty-row">
      <span>수량</span>
      <div class="stepper">
        <button type="button" id="qty-minus" class="step-btn" aria-label="수량 빼기">−</button>
        <input id="qty" type="number" min="1" max="99" value="1" inputmode="numeric" aria-label="수량" />
        <button type="button" id="qty-plus" class="step-btn" aria-label="수량 더하기">+</button>
      </div>
    </div>
    <div class="total"><span>총 결제금액</span><span id="total">${won(product.price)}</span></div>
    ${user
      ? `<div id="payment-section">
           <div id="payment-method"></div>
           <div id="agreement"></div>
           <button id="pay-btn" class="btn btn-block" disabled>결제 준비 중…</button>
         </div>`
      : `<a href="${loginUrl}" class="btn btn-block">로그인하고 결제하기</a>`}
  </div>`;

const qtyInput = document.getElementById("qty");
const totalEl = document.getElementById("total");

function quantity() {
  const q = Math.floor(Number(qtyInput.value));
  return Number.isFinite(q) ? Math.min(99, Math.max(1, q)) : 1;
}

// 토스 연동 방식은 클라이언트 키 종류로 자동 결정
//   - 결제위젯 키 (test_gck_ / live_gck_)  → 페이지 안에 결제수단 UI 를 그려 넣는 "결제위젯"
//   - API 개별 연동 키 (test_ck_ / live_ck_) → 버튼을 누르면 토스 결제창이 뜨는 "결제창"
const USE_WIDGET = /_gck_/.test(TOSS_CLIENT_KEY);
let widgets = null;

// 수량이 바뀌면 총액과 (결제위젯일 때) 위젯 금액을 갱신
async function setQuantity(n) {
  qtyInput.value = Math.min(99, Math.max(1, n));
  const amount = product.price * quantity();
  totalEl.textContent = won(amount);
  document.getElementById("qty-minus").disabled = quantity() <= 1;
  document.getElementById("qty-plus").disabled = quantity() >= 99;
  if (widgets) await widgets.setAmount({ currency: "KRW", value: amount });
}

qtyInput.addEventListener("change", () => setQuantity(quantity()));
document.getElementById("qty-minus").addEventListener("click", () => setQuantity(quantity() - 1));
document.getElementById("qty-plus").addEventListener("click", () => setQuantity(quantity() + 1));
setQuantity(1);

if (user) await preparePayment();

// 오프라인이거나 토스 결제 스크립트를 못 받았으면 결제 버튼을 막아 둠
// (토스 스크립트·주문 생성·결제 승인은 모두 인터넷이 필요 — 서비스 워커도 저장하지 않음)
async function preparePayment() {
  const payBtn = document.getElementById("pay-btn");
  if (!navigator.onLine || typeof TossPayments === "undefined") {
    payBtn.disabled = true;
    payBtn.textContent = "인터넷 연결 후 결제할 수 있어요";
    // 다시 연결되면 새로고침해서 토스 스크립트부터 다시 받음
    window.addEventListener("online", () => location.reload(), { once: true });
    return;
  }
  await setupPayment();

  // 결제 준비가 끝난 뒤 연결이 끊기면 버튼만 잠시 막음
  const syncOnline = () => {
    payBtn.disabled = !navigator.onLine;
    payBtn.textContent = navigator.onLine ? "결제하기" : "인터넷 연결 후 결제할 수 있어요";
  };
  window.addEventListener("online", syncOnline);
  window.addEventListener("offline", syncOnline);
}

async function setupPayment() {
  const payBtn = document.getElementById("pay-btn");
  const tossPayments = TossPayments(TOSS_CLIENT_KEY);
  // customerKey = 우리 회원 고유 id (토스가 "누가 결제했는지" 구분하는 값)
  let payment = null;

  if (USE_WIDGET) {
    // 결제위젯: 금액 설정 후 결제수단/약관 UI 를 페이지에 그림
    widgets = tossPayments.widgets({ customerKey: user.id });
    await widgets.setAmount({ currency: "KRW", value: product.price * quantity() });
    await Promise.all([
      widgets.renderPaymentMethods({ selector: "#payment-method", variantKey: "DEFAULT" }),
      widgets.renderAgreement({ selector: "#agreement", variantKey: "AGREEMENT" }),
    ]);
  } else {
    // 결제창: 페이지에는 버튼만 두고, 누르면 토스 결제창(팝업)에서 결제수단을 고름
    payment = tossPayments.payment({ customerKey: user.id });
  }

  payBtn.disabled = false;
  payBtn.textContent = "결제하기";

  payBtn.addEventListener("click", async () => {
    payBtn.disabled = true;
    errorBox.classList.add("hidden");
    try {
      // 1) DB 에 주문 생성 — 금액은 DB 가 상품 가격으로 계산 (브라우저 값 안 믿음)
      const { data: order, error } = await supabase.rpc("create_order", {
        p_product_id: product.id,
        p_quantity: quantity(),
      });
      if (error) throw new Error(error.message);

      // 2) 토스 결제창 열기 → 성공 시 success.html, 실패 시 fail.html 로 이동
      const common = {
        orderId: order.order_id,
        orderName: order.order_name,
        successUrl: new URL("success.html", location.href).href,
        failUrl: new URL("fail.html", location.href).href,
        customerEmail: user.email,
      };

      if (USE_WIDGET) {
        await widgets.setAmount({ currency: "KRW", value: order.amount }); // 서버 금액으로 맞춤
        await widgets.requestPayment(common);
      } else {
        await payment.requestPayment({
          ...common,
          method: "CARD", // 카드 + 간편결제(토스페이, 카카오페이 등)
          amount: { currency: "KRW", value: order.amount },
          card: { flowMode: "DEFAULT", useEscrow: false, useCardPoint: false, useAppCardOnly: false },
        });
      }
    } catch (err) {
      // 손님이 결제창을 닫은 경우는 에러로 보여주지 않음
      if (err?.code !== "USER_CANCEL") showError("결제를 진행할 수 없습니다: " + (err?.message ?? err));
    } finally {
      payBtn.disabled = !navigator.onLine;
    }
  });
}
