// 로그인 / 회원가입 페이지
import { supabase } from "../supabase.js";
import { renderHeader, getUser, isAdmin } from "../auth.js";

renderHeader();

const form = document.getElementById("auth-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmWrap = document.getElementById("confirm-wrap");
const confirmInput = document.getElementById("password-confirm");
const submitBtn = document.getElementById("submit-btn");
const message = document.getElementById("message");

let mode = "login";

// 로그인 후 이동할 페이지 (같은 사이트의 .html 페이지만 허용)
function nextPage(user) {
  const next = new URLSearchParams(location.search).get("next");
  if (next && /^[\w-]+\.html(\?[^#]*)?$/.test(next)) return next;
  return isAdmin(user) ? "admin.html" : "index.html";
}

// 이미 로그인 상태면 바로 이동
const current = await getUser();
if (current) location.replace(nextPage(current));

function showMessage(text, type = "error") {
  message.textContent = text;
  message.className = `alert alert-${type}`;
}

function setMode(newMode) {
  mode = newMode;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  confirmWrap.classList.toggle("hidden", mode === "login");
  passwordInput.autocomplete = mode === "login" ? "current-password" : "new-password";
  submitBtn.textContent = mode === "login" ? "로그인" : "회원가입";
  message.className = "alert hidden";
}

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => setMode(tab.dataset.mode)));

const KOREAN_ERRORS = {
  "Invalid login credentials": "이메일 또는 비밀번호가 올바르지 않습니다.",
  "User already registered": "이미 가입된 이메일입니다. 로그인해 주세요.",
  "Email not confirmed": "이메일 인증이 필요한 상태입니다. Supabase 설정에서 'Confirm email' 을 꺼 주세요.",
};

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !email.includes("@")) return showMessage("올바른 이메일을 입력해 주세요.");
  if (password.length < 6) return showMessage("비밀번호는 6자 이상이어야 합니다.");
  if (mode === "signup" && password !== confirmInput.value) return showMessage("비밀번호 확인이 일치하지 않습니다.");

  submitBtn.disabled = true;
  try {
    const { data, error } = mode === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });

    if (error) return showMessage(KOREAN_ERRORS[error.message] ?? error.message);

    if (!data.session) {
      // 이메일 인증이 켜져 있으면 세션이 바로 생기지 않음
      return showMessage("가입은 되었지만 바로 로그인되지 않았습니다. Supabase 에서 'Confirm email' 설정을 꺼 주세요.", "info");
    }
    location.replace(nextPage(data.user));
  } finally {
    submitBtn.disabled = false;
  }
});
