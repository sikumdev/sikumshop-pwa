// 로그인 상태 확인, 페이지 접근 제한, 상단 메뉴 표시
import { supabase, isAuthRetryableFetchError } from "./supabase.js";
import { ADMIN_EMAIL } from "./config.js";

export async function getUser() {
  // 오프라인: 기기에 저장된 로그인 기록으로 바로 판단 (로그인 연장 재시도 30초를 기다리지 않음)
  if (!navigator.onLine) return savedUser();
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return data.session.user;
  // 온라인으로 표시되지만 실제로는 연결이 안 돼 로그인 유효 시간(약 1시간) 연장에 실패한 경우:
  // supabase-js 는 기기에 저장된 로그인 기록을 지우지 않고 남겨 두므로, 그 기록으로 "로그인한 화면"을 보여줌.
  // (로그인 화면으로 보내면 오프라인 안내 페이지만 뜸) 연결되면 supabase-js 가 자동으로 연장함.
  // 화면 표시용일 뿐 — 주문 같은 데이터는 서버가 로그인을 다시 확인해야만 받을 수 있음 (RLS)
  if (isAuthRetryableFetchError(error)) return savedUser();
  return null;
}

function savedUser() {
  try {
    return JSON.parse(localStorage.getItem(supabase.auth.storageKey))?.user ?? null;
  } catch {
    return null;
  }
}

export function isAdmin(user) {
  return !!user && user.email === ADMIN_EMAIL;
}

// 로그인 안 했으면 로그인 페이지로 보내고, 로그인 후 원래 페이지로 돌아오게 함
export async function requireLogin() {
  const user = await getUser();
  if (!user) {
    const here = location.pathname.split("/").pop() + location.search;
    location.replace("login.html?next=" + encodeURIComponent(here));
    return new Promise(() => {}); // 이동하는 동안 아래 코드가 실행되지 않도록 대기
  }
  return user;
}

// 관리자가 아니면 메인으로 보냄 (화면용 체크 — 실제 데이터 보호는 DB RLS 가 담당)
export async function requireAdmin() {
  const user = await requireLogin();
  if (!isAdmin(user)) {
    location.replace("index.html");
    return new Promise(() => {});
  }
  return user;
}

export async function logout() {
  await supabase.auth.signOut();
  location.href = "index.html";
}

// 메뉴 아이콘 — 모바일 하단 탭바에서만 보임 (데스크톱은 CSS 로 숨김)
const svg = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  home: svg(`<path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>`),
  orders: svg(`<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>`),
  admin: svg(`<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`),
  login: svg(`<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`),
  logout: svg(`<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>`),
};

// 모든 페이지 상단의 <header id="site-header"> 를 채움
// 같은 메뉴가 데스크톱에서는 오른쪽 위 메뉴, 모바일(640px 이하)에서는 화면 아래 탭바로 보임
export async function renderHeader() {
  const header = document.getElementById("site-header");
  if (!header) return;
  const user = await getUser();

  const page = location.pathname.split("/").pop() || "index.html";
  const link = (href, icon, label, { activeOn = [href], extraClass = "" } = {}) => {
    const active = activeOn.includes(page);
    return `<a href="${href}" class="nav-item ${extraClass}${active ? " active" : ""}"${page === href ? ` aria-current="page"` : ""}>${ICONS[icon]}<span>${label}</span></a>`;
  };

  const links = [link("index.html", "home", "상품", { activeOn: ["index.html", "product.html"] })];
  if (user) {
    links.push(link("my-orders.html", "orders", "내 결제 내역"));
    if (isAdmin(user)) links.push(link("admin.html", "admin", "관리자"));
    links.push(`<span class="nav-email">${escapeHtml(user.email)}</span>`);
    links.push(`<button type="button" class="btn-link nav-item" id="logout-btn">${ICONS.logout}<span>로그아웃</span></button>`);
  } else {
    links.push(link("login.html", "login", "로그인 / 회원가입", { extraClass: "btn btn-small" }));
  }

  header.innerHTML = `
    <div class="container header-inner">
      <a href="index.html" class="logo" aria-label="sikumshop 홈">sikum<span>shop</span></a>
      <nav class="nav" aria-label="주요 메뉴">${links.join("")}</nav>
    </div>`;

  document.getElementById("logout-btn")?.addEventListener("click", logout);
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}
