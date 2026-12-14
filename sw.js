// =====================================================================
// sikumshop 서비스 워커 — 오프라인 캐시
//   브라우저와 네트워크 사이에서 요청을 받아, 한 번 받아 둔 사본(캐시)으로도 응답할 수 있게 해 준다.
//
//   ※ 이 파일이나 precache 목록을 바꿨다면 CACHE_VERSION 을 올려 주세요 (v2 → v3).
//     그래야 사용자 기기에 남아 있는 옛 캐시가 지워지고 새 파일로 바뀝니다.
//
//   요청별 전략
//   ┌──────────────────────────────┬──────────────────────────────────────────────┐
//   │ 결제 흐름 (isPaymentFlow)       │ 절대 저장 안 함. 항상 서버에서 새로 받음          │
//   │  - success/fail 페이지·스크립트  │   네트워크 전용 + 브라우저 HTTP 캐시도 끔(no-store) │
//   │  - 토스, Supabase 로그인/주문/   │   가로채지 않고 그대로 네트워크로                  │
//   │    주문 생성(rpc)/결제 승인 함수  │                                              │
//   │ 페이지(HTML)                   │ 네트워크 우선 → 저장본 → offline.html            │
//   │ 우리 css/js                    │ 네트워크 우선 (서버에 바뀌었는지 매번 확인)         │
//   │ 아이콘                         │ 캐시 우선                                      │
//   │ supabase-js (CDN)             │ 저장본 먼저 + 뒤에서 갱신                         │
//   │ 상품 정보 (공개 데이터)           │ 네트워크 우선                                   │
//   │ 상품 이미지                     │ 캐시 우선 (최대 30장, 없으면 회색 자리 표시)        │
//   └──────────────────────────────┴──────────────────────────────────────────────┘
// =====================================================================
const CACHE_VERSION = "v2";
const STATIC = `sikumshop-static-${CACHE_VERSION}`;   // 사이트 css/js/아이콘
const PAGES = `sikumshop-pages-${CACHE_VERSION}`;     // 페이지(HTML) — offline.html 이 이 이름으로 찾음
const RUNTIME = `sikumshop-runtime-${CACHE_VERSION}`; // supabase-js 라이브러리, 공개 상품 정보
const IMAGES = `sikumshop-images-${CACHE_VERSION}`;   // 상품 이미지
const MAX_IMAGES = 30;

// 설치할 때 미리 받아 두는 파일 (sw.js 위치 기준 상대 경로 → GitHub Pages 하위 경로에서도 동작)
// 자주 보는 페이지: 처음 방문한 직후 인터넷이 끊겨도 열리도록.
//   login/admin 은 오프라인에선 쓸 수 없어서, success/fail 은 결제 결과라서 넣지 않음.
const PRECACHE_PAGES = [
  "index.html",
  "product.html",
  "my-orders.html",
  "offline.html",
];
const PRECACHE_STATIC = [
  "css/style.css",
  "js/config.js",
  "js/supabase.js",
  "js/auth.js",
  "js/format.js",
  "js/pwa.js",
  "js/pages/index.js",
  "js/pages/product.js",
  "js/pages/my-orders.js",
  "manifest.webmanifest",
  "icons/favicon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

// js/supabase.js 가 불러오는 주소와 같아야 함 (바꾸면 여기도 함께)
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
const MAX_MODULES = 30;
const IMPORT_RE = /(?:from|import)\s*\(?\s*["'](\/npm\/[^"']+)["']/g;

// ---------- 결제 흐름: 어떤 캐시도 쓰지 않는 요청 ----------
const PAYMENT_FILES = ["success.html", "fail.html", "success.js", "fail.js"];

function isPaymentFlow(url) {
  if (url.origin === self.location.origin) {
    return PAYMENT_FILES.includes(url.pathname.split("/").pop());
  }
  const host = url.hostname;
  if (host.endsWith("tosspayments.com") || host.endsWith("toss.im")) return true;
  if (host.endsWith(".supabase.co")) {
    // 로그인, 결제 승인 함수, 주문 생성(rpc), 주문 조회
    return /^\/(auth|functions)\/v1\/|^\/rest\/v1\/(rpc\/|orders)/.test(url.pathname);
  }
  return false;
}

// ---------- 설치 · 활성화 ----------
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // 하나라도 못 받으면 설치 실패 → 다음 방문 때 다시 시도 (반쯤 저장된 상태로 켜지지 않게)
    await Promise.all([precache(PAGES, PRECACHE_PAGES), precache(STATIC, PRECACHE_STATIC)]);
    // CDN 은 잠깐 안 돼도 설치를 막지 않음 (나중에 방문할 때 저장됨)
    await warmModules(SUPABASE_JS);
    await self.skipWaiting();
  })());
});

// 새 버전이 켜지면 옛 버전 캐시를 지우고, 열려 있는 페이지도 바로 새 서비스 워커가 맡음
self.addEventListener("activate", (event) => {
  const current = [STATIC, PAGES, RUNTIME, IMAGES];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith("sikumshop-") && !current.includes(k)).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

// ---------- 요청 처리 ----------
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // 주문 생성·결제 승인 같은 쓰기 요청은 손대지 않음

  const url = new URL(req.url);

  if (isPaymentFlow(url)) {
    if (url.origin !== self.location.origin) return; // 토스·Supabase: 가로채지 않음
    return event.respondWith(networkOnly(req));       // success/fail: 항상 서버의 최신본
  }

  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") return event.respondWith(handlePage(req, url));
    if (url.pathname.includes("/icons/")) return event.respondWith(cacheFirst(req, STATIC));
    // css/js: 고친 코드가 바로 반영되도록 네트워크 우선 + 브라우저 HTTP 캐시 대신 서버에 확인
    return event.respondWith(networkFirst(req, STATIC, { cache: "no-cache" }));
  }

  // supabase-js 라이브러리(CDN): 저장본으로 먼저 응답하고 뒤에서 최신으로 갱신
  if (url.hostname === "cdn.jsdelivr.net") return event.respondWith(staleWhileRevalidate(req, event));

  // 상품 목록·상세 데이터: 누구나 볼 수 있는 공개 정보만 저장
  if (url.hostname.endsWith(".supabase.co") && url.pathname === "/rest/v1/products") {
    return event.respondWith(networkFirst(req, RUNTIME));
  }

  // 상품 이미지
  if (url.hostname.endsWith("picsum.photos")) {
    return event.respondWith(cacheFirst(req, IMAGES, MAX_IMAGES, imagePlaceholder));
  }

  // 그 밖의 요청은 가로채지 않고 그대로 네트워크로
});

// 페이지: 네트워크 우선 → 실패(오프라인)하면 저장본 → 그것도 없으면 offline.html
async function handlePage(req, url) {
  // product.html?id=1 과 ?id=2 는 같은 HTML 이므로 ? 앞 경로만 키로 사용
  const key = url.origin + url.pathname.replace(/\/$/, "/index.html");
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) {
      const cache = await caches.open(PAGES);
      await cache.put(key, res.clone());
    }
    return res;
  } catch {
    const saved = await caches.match(key, { cacheName: PAGES });
    return saved ?? offlinePage();
  }
}

// 결제 흐름: 저장본을 절대 쓰지 않음. 오프라인이면 안내 페이지 (offline.html 이 주소를 보고 결제용 문구로 바꿈)
async function networkOnly(req) {
  try {
    return await fetch(req, { cache: "no-store" });
  } catch (err) {
    if (req.mode === "navigate") return offlinePage();
    throw err;
  }
}

async function offlinePage() {
  const offline = await caches.match(new URL("offline.html", self.registration.scope).href);
  return offline ?? Response.error();
}

async function networkFirst(req, cacheName, fetchOptions) {
  try {
    const res = await fetch(req, fetchOptions);
    if (res.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const saved = await caches.match(req, { cacheName, ignoreVary: true });
    if (saved) return saved;
    throw err;
  }
}

async function cacheFirst(req, cacheName, maxEntries, fallback) {
  const saved = await caches.match(req, { cacheName, ignoreVary: true });
  if (saved) return saved;
  try {
    const res = await fetch(req);
    // 다른 사이트 이미지는 내용을 못 보는 'opaque' 응답(status 0)으로 오지만 <img> 표시에는 문제없음
    if (res.ok || res.type === "opaque") {
      const cache = await caches.open(cacheName);
      await cache.put(req, res.clone());
      if (maxEntries) trimCache(cache, maxEntries);
    }
    return res;
  } catch (err) {
    if (fallback) return fallback();
    throw err;
  }
}

async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(RUNTIME);
  const saved = await cache.match(req, { ignoreVary: true });
  const update = fetch(req)
    .then((res) => {
      if (res.ok) return cache.put(req, res.clone()).then(() => res);
      return res;
    });
  if (saved) {
    event.waitUntil(update.catch(() => {})); // 오프라인이면 갱신은 조용히 건너뜀
    return saved;
  }
  return update;
}

// ---------- 도우미 ----------
// 브라우저 HTTP 캐시를 건너뛰고(reload) 서버의 최신본을 받아 저장
async function precache(cacheName, paths) {
  const cache = await caches.open(cacheName);
  await Promise.all(paths.map(async (path) => {
    const url = new URL(path, self.registration.scope).href; // handlePage 의 키와 같은 모양
    const res = await fetch(new Request(url, { cache: "reload" }));
    if (!res.ok) throw new Error(`precache 실패: ${path} (${res.status})`);
    await cache.put(url, res);
  }));
}

// supabase-js 는 하위 모듈(auth-js, postgrest-js …)을 또 import 하므로 따라가며 모두 저장
async function warmModules(entry) {
  const cache = await caches.open(RUNTIME);
  const seen = new Set();
  const queue = [entry];
  while (queue.length && seen.size < MAX_MODULES) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const code = await res.clone().text();
      await cache.put(url, res);
      for (const [, path] of code.matchAll(IMPORT_RE)) queue.push(new URL(path, url).href);
    } catch { /* 오프라인 등 — 건너뜀 */ }
  }
}

// 저장 안 된 상품 이미지를 오프라인에서 요청하면 깨진 그림 대신 회색 상자
function imagePlaceholder() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#eef0f3"/><text x="200" y="210" font-size="22" text-anchor="middle" fill="#8b95a1" font-family="sans-serif">오프라인</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
}

// 오래된 것부터 지워서 개수 제한
async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - maxEntries; i++) await cache.delete(keys[i]);
}
