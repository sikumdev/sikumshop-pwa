// 로그인 상태 확인, 페이지 접근 제한, 상단 메뉴 표시
import { supabase } from "./supabase.js";
import { ADMIN_EMAIL } from "./config.js";

export async function getUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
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

// 모든 페이지 상단의 <header id="site-header"> 를 채움
export async function renderHeader() {
  const header = document.getElementById("site-header");
  if (!header) return;
  const user = await getUser();

  const links = [`<a href="index.html">상품</a>`];
  if (user) {
    links.push(`<a href="my-orders.html">내 결제 내역</a>`);
    if (isAdmin(user)) links.push(`<a href="admin.html">관리자</a>`);
    links.push(`<span class="nav-email">${escapeHtml(user.email)}</span>`);
    links.push(`<button type="button" class="btn-link" id="logout-btn">로그아웃</button>`);
  } else {
    links.push(`<a href="login.html" class="btn btn-small">로그인 / 회원가입</a>`);
  }

  header.innerHTML = `
    <div class="container header-inner">
      <a href="index.html" class="logo">GOODS<span>SHOP</span></a>
      <nav class="nav">${links.join("")}</nav>
    </div>`;

  document.getElementById("logout-btn")?.addEventListener("click", logout);
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}
