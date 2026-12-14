// 내 결제 내역 페이지
import { supabase } from "../supabase.js";
import { renderHeader, requireLogin, escapeHtml } from "../auth.js";
import { won, dateTime, statusBadge, isTestReceipt } from "../format.js";

renderHeader();
const user = await requireLogin();

const tbody = document.getElementById("orders");
const errorBox = document.getElementById("error");

// RLS 가 본인 주문만 돌려주지만, 관리자 계정일 때를 위해 user_id 로도 한 번 더 거름
const { data: orders, error } = await supabase
  .from("orders")
  .select("*")
  .eq("user_id", user.id)
  .order("created_at", { ascending: false });

if (error) {
  errorBox.textContent = "결제 내역을 불러오지 못했습니다: " + error.message;
  errorBox.classList.remove("hidden");
  tbody.innerHTML = "";
} else if (!orders.length) {
  tbody.innerHTML = `<tr><td colspan="7" class="empty">아직 결제 내역이 없어요. <a href="index.html" style="color:var(--primary)">굿즈 보러가기</a></td></tr>`;
} else {
  tbody.innerHTML = orders.map((o) => `
    <tr>
      <td>${dateTime(o.created_at)}</td>
      <td>${escapeHtml(o.product_name)}</td>
      <td class="num">${o.quantity}</td>
      <td class="num">${won(o.amount)}</td>
      <td>${statusBadge(o.status)}</td>
      <td>${escapeHtml(o.method ?? "-")}</td>
      <td>${isTestReceipt(o.receipt_url) ? `<span class="muted" title="테스트 결제는 영수증이 조회되지 않아요">테스트 결제</span>` : o.receipt_url ? `<a href="${escapeHtml(o.receipt_url)}" target="_blank" rel="noopener" style="color:var(--primary)">보기</a>` : "-"}</td>
    </tr>`).join("");
}
