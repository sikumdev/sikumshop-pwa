// 결제 실패 리다이렉트 페이지 (?code=...&message=...&orderId=...)
import { renderHeader } from "../auth.js";

renderHeader();

const params = new URLSearchParams(location.search);
document.getElementById("fail-message").textContent = params.get("message") ?? "결제가 완료되지 않았습니다.";
document.getElementById("fail-code").textContent = params.get("code") ?? "-";
document.getElementById("fail-order").textContent = params.get("orderId") ?? "-";
