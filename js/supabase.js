// 모든 페이지가 함께 쓰는 Supabase 클라이언트
import { createClient, isAuthRetryableFetchError } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 공개 상품 정보(products) 조회 전용 — 로그인과 무관한 연결.
// 로그인 유효 시간이 지난 채 오프라인이면 supabase 의 모든 요청이 "로그인 연장" 재시도(최대 30초)를 기다리는데,
// 이 연결은 로그인을 쓰지 않으므로 바로 서비스 워커의 저장본을 받는다. (products 는 RLS 상 누구나 조회 가능)
export const publicSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sikumshop-public" },
});

// 오프라인이면 서버에 묻지 않고 바로 "불러오기 실패"로 처리 (로그인이 필요한 주문 조회에서 30초 대기 방지)
export const offlineResult = () => ({ data: null, error: new Error("오프라인") });

// "인터넷이 안 돼서 실패한 것"인지 판별 (auth.js 의 오프라인 로그인 처리에서 사용)
export { isAuthRetryableFetchError };
