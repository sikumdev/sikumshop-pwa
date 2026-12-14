// =====================================================================
// PWA 공통 스크립트 (모든 페이지에서 로드)
//   1) 서비스 워커 등록 — 오프라인 캐시 (sw.js)
//   2) 오프라인 안내 띠
//   3) "홈 화면에 추가" 안내 시트 — 모바일 첫 방문 시 살짝
// 이 파일은 Supabase·토스 코드와 독립적이라 오프라인에서도 동작한다.
// =====================================================================

// ---------- 1) 서비스 워커 ----------
if ("serviceWorker" in navigator) {
  const register = () =>
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("[pwa] 서비스 워커 등록 실패", err));
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register);
}

// ---------- 2) 오프라인 안내 띠 ----------
function renderOfflineBar() {
  let bar = document.getElementById("offline-bar");
  if (navigator.onLine) {
    bar?.remove();
    return;
  }
  if (bar) return;
  bar = document.createElement("div");
  bar.id = "offline-bar";
  bar.className = "offline-bar";
  bar.setAttribute("role", "status");
  bar.textContent = "오프라인 상태예요 · 저장된 화면을 보여드려요";
  const header = document.getElementById("site-header");
  if (header) header.after(bar);
  else document.body.prepend(bar);
}
window.addEventListener("online", renderOfflineBar);
window.addEventListener("offline", renderOfflineBar);
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderOfflineBar);
else renderOfflineBar();

// ---------- 3) "홈 화면에 추가" 안내 ----------
const INSTALL_KEY = "sikumshop.installPrompt"; // 닫은(또는 설치한) 시각
const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;    // 닫으면 30일 동안 다시 안 띄움
const SHOW_DELAY_MS = 3000;
const PROMPT_PAGES = ["index.html"]; // 홈(상품 목록)에서만 — 상품 상세의 결제 버튼을 가리지 않도록

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// 카카오톡·인스타그램 등 앱 안의 브라우저는 홈 화면 추가가 안 됨
const isInAppBrowser = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\/|DaumApps|everytimeApp|; wv\)/i.test(ua);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isMobile = () => window.matchMedia("(pointer: coarse) and (max-width: 1024px)").matches;
const currentPage = location.pathname.split("/").pop() || "index.html";

function readSnooze() {
  try { return Number(localStorage.getItem(INSTALL_KEY)) || 0; } catch { return 0; }
}
function snooze() {
  try { localStorage.setItem(INSTALL_KEY, String(Date.now())); } catch { /* 사파리 개인정보 보호 모드 등 */ }
}

function canShowPrompt() {
  return isMobile()
    && !isStandalone()
    && !isInAppBrowser
    && PROMPT_PAGES.includes(currentPage)
    && Date.now() - readSnooze() > SNOOZE_MS;
}

let deferredPrompt = null; // 안드로이드 크롬이 주는 "설치 요청" 이벤트 보관
let scheduled = false;
let sheet = null;

// 안드로이드 크롬·삼성 인터넷: 브라우저 기본 설치 배너 대신 우리 안내 시트를 사용
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event;
  schedule("android");
});

window.addEventListener("appinstalled", () => {
  snooze();
  deferredPrompt = null;
  hideSheet();
});

// 아이폰·아이패드: 설치 이벤트가 없어서 "공유 → 홈 화면에 추가" 방법을 안내
if (isIOS) schedule("ios");

function schedule(kind) {
  if (scheduled || !canShowPrompt()) return;
  scheduled = true;
  setTimeout(() => showSheet(kind), SHOW_DELAY_MS);
}

const SHARE_ICON = `<svg class="inline-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`;

function showSheet(kind) {
  if (sheet || !canShowPrompt()) return;
  if (kind === "android" && !deferredPrompt) return;

  sheet = document.createElement("div");
  sheet.className = "install-sheet";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-labelledby", "install-title");
  sheet.setAttribute("aria-describedby", "install-desc");
  sheet.innerHTML = `
    <img src="icons/icon-192.png" alt="" class="install-icon" width="48" height="48" />
    <div class="install-text">
      <strong id="install-title">sikumshop 앱으로 쓰기</strong>
      <p id="install-desc">${kind === "ios"
        ? `Safari의 공유 버튼 ${SHARE_ICON}(또는 ⋯ 메뉴 → 공유)에서 <b>‘홈 화면에 추가’</b>를 눌러 주세요.`
        : "홈 화면에 추가하면 앱처럼 바로 열 수 있어요."}</p>
    </div>
    ${kind === "android" ? `<button type="button" class="btn btn-small install-btn">설치</button>` : ""}
    <button type="button" class="install-close" aria-label="안내 닫기">✕</button>`;
  document.body.append(sheet);
  requestAnimationFrame(() => requestAnimationFrame(() => sheet?.classList.add("show")));

  sheet.querySelector(".install-close").addEventListener("click", () => {
    snooze();
    hideSheet();
  });
  sheet.querySelector(".install-btn")?.addEventListener("click", async () => {
    if (!deferredPrompt) return hideSheet();
    deferredPrompt.prompt(); // 크롬의 "앱 설치" 확인 창
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    snooze();
    hideSheet();
  });
  document.addEventListener("keydown", onEscape);
}

function onEscape(event) {
  if (event.key === "Escape") {
    snooze();
    hideSheet();
  }
}

function hideSheet() {
  document.removeEventListener("keydown", onEscape);
  if (!sheet) return;
  const el = sheet;
  sheet = null;
  el.classList.remove("show");
  const remove = () => el.remove();
  el.addEventListener("transitionend", remove, { once: true });
  setTimeout(remove, 400); // 애니메이션을 끈 환경 대비
}
