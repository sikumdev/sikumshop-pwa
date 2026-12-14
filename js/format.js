// 화면 표시용 포맷 함수
import { escapeHtml } from "./auth.js";

export const won = (n) => Number(n ?? 0).toLocaleString("ko-KR") + "원";

export const dateTime = (iso) =>
  iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "-";

const STATUS = {
  paid: ["결제완료", "badge-paid"],
  pending: ["결제대기", "badge-pending"],
  failed: ["결제실패", "badge-failed"],
};

export function statusBadge(status) {
  const [label, cls] = STATUS[status] ?? [status, ""];
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

// 토스 테스트 결제의 영수증 주소(dashboard-sandbox)는 조회되지 않으므로 링크 대신 안내 표시
export const isTestReceipt = (url) => !!url && url.includes("sandbox");
