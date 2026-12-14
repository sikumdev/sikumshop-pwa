// 관리자 페이지 — 모든 회원의 결제 내역
// 관리자 여부는 화면에서도 확인하지만, 진짜 보호는 DB RLS(is_admin())가 담당.
import { supabase, offlineResult } from "../supabase.js";
import { renderHeader, requireAdmin, escapeHtml } from "../auth.js";
import { won, dateTime, statusBadge, loadError } from "../format.js";

renderHeader();
await requireAdmin();

const tbody = document.getElementById("orders");
const errorBox = document.getElementById("error");
const filter = document.getElementById("status-filter");

let orders = [];

async function load() {
  tbody.innerHTML = `<tr><td colspan="8" class="empty">불러오는 중…</td></tr>`;
  const { data, error } = navigator.onLine
    ? await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
    : offlineResult();

  if (error) {
    errorBox.textContent = loadError("결제 내역을", error);
    errorBox.classList.remove("hidden");
    tbody.innerHTML = "";
    return;
  }
  errorBox.classList.add("hidden");
  orders = data;
  renderStats();
  renderTable();
}

function renderStats() {
  const paid = orders.filter((o) => o.status === "paid");
  document.getElementById("stat-total").textContent = won(paid.reduce((sum, o) => sum + o.amount, 0));
  document.getElementById("stat-paid").textContent = paid.length + "건";
  document.getElementById("stat-users").textContent = new Set(paid.map((o) => o.user_id)).size + "명";
}

function renderTable() {
  const rows = filter.value === "all" ? orders : orders.filter((o) => o.status === filter.value);
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty">해당하는 결제 내역이 없습니다.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map((o) => `
    <tr>
      <td data-label="주문일시">${dateTime(o.created_at)}</td>
      <td data-label="회원 이메일">${escapeHtml(o.user_email)}</td>
      <td data-label="상품">${escapeHtml(o.product_name)}</td>
      <td data-label="수량" class="num">${o.quantity}</td>
      <td data-label="금액" class="num">${won(o.amount)}</td>
      <td data-label="상태">${statusBadge(o.status)}</td>
      <td data-label="결제수단">${escapeHtml(o.method ?? "-")}</td>
      <td data-label="주문번호" class="muted" style="font-size:12px">${escapeHtml(o.order_id)}</td>
    </tr>`).join("");
}

filter.addEventListener("change", renderTable);
document.getElementById("refresh-btn").addEventListener("click", load);

load();
