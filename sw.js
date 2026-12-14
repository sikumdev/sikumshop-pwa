// =====================================================================
// sikumshop 서비스 워커 — 오프라인 캐시
//   브라우저와 네트워크 사이에서 요청을 받아, 한 번 받아 둔 사본(캐시)으로도 응답할 수 있게 해 준다.
//
//   ※ 이 파일이나 precache 목록을 바꿨다면 CACHE_VERSION 을 올려 주세요 (v1 → v2).
//     그래야 사용자 기기에 남아 있는 옛 캐시가 지워지고 새 파일로 바뀝니다.
//
//   [저장하지 않는 것] 로그인·주문 조회·결제 승인(Supabase auth/orders/rpc/functions),
//   토스페이먼츠 요청, success/fail 페이지 → 개인 정보·결제 정보는 캐시에 남지 않음.
// =====================================================================
const CACHE_VERSION = "v1";
const STATIC = `sikumshop-static-${CACHE_VERSION}`;   // 사이트 css/js/아이콘
const PAGES = `sikumshop-pages-${CACHE_VERSION}`;     // 방문한 페이지(HTML)
const RUNTIME = `sikumshop-runtime-${CACHE_VERSION}`; // supabase-js 라이브러리, 공개 상품 정보
const IMAGES = `sikumshop-images-${CACHE_VERSION}`;   // 상품 이미지
const MAX_IMAGES = 30;

// 설치할 때 미리 받아 두는 파일 (sw.js 위치 기준 상대 경로 → GitHub Pages 하위 경로에서도 동작)
const PRECACHE = [
  "offline.html",
  "css/style.css",
  "js/config.js",
  "js/supabase.js",
  "js/auth.js",
  "js/format.js",
  "js/pwa.js",
  "manifest.webmanifest",
  "icons/favicon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

// 결제 결과 페이지는 항상 서버에서 새로 받음 (저장본으로 열리면 안 됨)
const NEVER_CACHE_PAGES = ["success.html", "fail.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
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

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // 주문 생성·결제 승인 같은 쓰기 요청은 손대지 않음

  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") return event.respondWith(handlePage(req, url));
    if (url.pathname.includes("/icons/")) return event.respondWith(cacheFirst(req, STATIC));
    return event.respondWith(networkFirst(req, STATIC)); // css/js: 고친 코드가 바로 반영되도록 네트워크 우선
  }

  // supabase-js 라이브러리(CDN): 저장본으로 먼저 응답하고 뒤에서 최신으로 갱신
  if (url.hostname === "cdn.jsdelivr.net") return event.respondWith(staleWhileRevalidate(req, event));

  // 상품 목록·상세 데이터: 누구나 볼 수 있는 공개 정보만 저장 (orders 등은 저장 안 함)
  if (url.hostname.endsWith(".supabase.co") && url.pathname === "/rest/v1/products") {
    return event.respondWith(networkFirst(req, RUNTIME));
  }

  // 상품 이미지
  if (url.hostname.endsWith("picsum.photos")) return event.respondWith(cacheFirst(req, IMAGES, MAX_IMAGES));

  // 그 밖의 요청(Supabase 로그인/주문/함수, 토스페이먼츠 등)은 가로채지 않고 그대로 네트워크로
});

// 페이지: 네트워크 우선 → 실패(오프라인)하면 방문했던 저장본 → 그것도 없으면 offline.html
async function handlePage(req, url) {
  const file = url.pathname.split("/").pop() || "index.html";
  const cacheable = !NEVER_CACHE_PAGES.includes(file);
  // product.html?id=1 과 ?id=2 는 같은 HTML 이므로 ? 앞 경로만 키로 사용
  const key = url.origin + url.pathname.replace(/\/$/, "/index.html");

  try {
    const res = await fetch(req);
    if (cacheable && res.ok) {
      const cache = await caches.open(PAGES);
      await cache.put(key, res.clone());
    }
    return res;
  } catch {
    if (cacheable) {
      const saved = await caches.match(key, { cacheName: PAGES });
      if (saved) return saved;
    }
    const offline = await caches.match(new URL("offline.html", self.registration.scope).href);
    return offline ?? Response.error();
  }
}

async function networkFirst(req, cacheName) {
  try {
    const res = await fetch(req);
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

async function cacheFirst(req, cacheName, maxEntries) {
  const saved = await caches.match(req, { cacheName, ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(req);
  // 다른 사이트 이미지는 내용을 못 보는 'opaque' 응답(status 0)으로 오지만 <img> 표시에는 문제없음
  if (res.ok || res.type === "opaque") {
    const cache = await caches.open(cacheName);
    await cache.put(req, res.clone());
    if (maxEntries) trimCache(cache, maxEntries);
  }
  return res;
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

// 오래된 것부터 지워서 개수 제한
async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - maxEntries; i++) await cache.delete(keys[i]);
}
