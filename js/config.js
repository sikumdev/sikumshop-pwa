// =====================================================================
// 사이트 설정값 — Supabase 프로젝트를 만든 뒤 아래 두 값을 채워 주세요.
//   Supabase 대시보드 → Project Settings → API Keys
//   (anon key 또는 sb_publishable_... 로 시작하는 Publishable key 둘 다 사용 가능)
//
// ※ 여기 있는 값들은 브라우저에 공개되어도 괜찮은 "공개용" 값입니다.
//   - anon key  : RLS 규칙 안에서만 동작하는 공개 키
//   - 토스 클라이언트 키 : 결제창을 띄우는 용도의 공개 키
//   토스 "시크릿 키"와 Supabase "service_role 키"는 절대 여기에 넣지 마세요.
// =====================================================================
export const SUPABASE_URL = "https://updtmwmumkgqyeeruknq.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_Goywgne9D28UUNiZmyx3zg_G4e9y5px";

// 토스페이먼츠 "테스트" 클라이언트 키 (개발자센터 → API 개별 연동 키)
//   test_ck_…  → 결제창 방식 / test_gck_… (결제위젯 연동 키) → 결제위젯 방식 으로 자동 전환
//   시크릿 키는 같은 종류(test_sk_… 또는 test_gsk_…)를 Edge Function secret 에 등록해야 함
export const TOSS_CLIENT_KEY = "test_ck_c19EIoPLIWlciaqXrYmBYR7nH8Or1v9jwN";

// 이 이메일로 로그인하면 관리자 페이지로 이동 (실제 권한은 DB 의 is_admin() 이 검사)
export const ADMIN_EMAIL = "admin@admin.com";
