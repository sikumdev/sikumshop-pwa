# GOODS SHOP — 바이브코딩으로 해 본 토스페이먼츠 결제 연동 실습

AI(Claude Code)와 대화하며 코드를 만드는 **바이브코딩** 방식으로, 작은 굿즈 쇼핑몰에 **토스페이먼츠 결제(테스트 모드)** 를 붙여 본 실습 프로젝트입니다.
회원가입 → 굿즈 결제 → 내 결제 내역 → 관리자 전체 결제 내역까지 동작해요. 테스트 키를 쓰기 때문에 **실제 돈은 나가지 않아요.**

- 사이트: https://sikumdev.github.io/toss-payments-vibe-practice/

> ⚠️ **이 사이트가 동작하지 않을 수 있어요**
> 위 사이트는 작성자의 Supabase 무료 프로젝트에 연결되어 있어서, 프로젝트가 일시정지(한동안 미사용 시 자동)되거나 삭제되면 상품이 뜨지 않고 로그인·결제도 되지 않아요.
> 직접 실습하려면 **본인 Supabase 프로젝트와 토스페이먼츠 테스트 키를 발급받아** `js/config.js` 와 Supabase Secrets 에 넣어야 해요 → [3. 처음부터 새로 만들 때](#3-처음부터-새로-만들-때-새-supabase-프로젝트) 참고.
>
> 참고: Supabase **액세스 토큰(`sbp_…`)을 삭제해도 사이트는 멈추지 않아요.** 토큰은 CLI로 프로젝트를 관리(DB 반영·함수 배포)할 때만 쓰는 열쇠이고, 사이트는 `js/config.js` 의 공개 키로 동작해요.

| 구성 | 사용 기술 |
|---|---|
| 화면 | HTML / CSS / JavaScript (빌드 없음) → GitHub Pages |
| 로그인·DB | Supabase (Auth, Postgres, Edge Function) |
| 결제 | 토스페이먼츠 JS SDK v2 — 테스트 키 |

## 페이지

| 페이지 | 하는 일 |
|---|---|
| `index.html` | 굿즈 목록 |
| `login.html` | 로그인 / 회원가입 (이메일 인증 없이 바로 가입) |
| `product.html` | 상품 상세, 수량 선택, 결제하기 |
| `success.html` / `fail.html` | 결제 성공(승인 처리) / 실패 안내 |
| `my-orders.html` | 내 결제 내역 |
| `admin.html` | 관리자(`admin@admin.com`)만 — 모든 회원의 결제 내역과 합계 |

## 결제가 처리되는 흐름 (실습 핵심)

```
① 결제하기 클릭 → DB가 상품 가격으로 금액을 계산해 "결제대기" 주문 생성
② 토스 결제창에서 결제수단 선택·인증            ← 아직 돈이 나가지 않은 상태
③ 토스가 success.html 로 돌려보냄 (paymentKey, orderId, amount)
④ success.html → Supabase Edge Function 에 "승인해 주세요" 요청
⑤ Edge Function 이 본인 주문인지, 금액이 DB와 같은지 확인
   → 토스 시크릿 키로 결제 승인 API 호출 → DB 주문을 "결제완료"로 변경
```

배운 점
- **결제는 "요청(인증)"과 "승인" 두 단계**예요. 승인 API를 호출해야 결제가 확정돼요.
- **시크릿 키는 브라우저에 두면 안 돼요.** GitHub Pages 에는 서버가 없어서, 승인은 Supabase Edge Function(작은 서버 코드)에서 해요.
- **금액은 브라우저 값을 믿지 않아요.** DB가 계산한 금액과 토스가 돌려준 금액이 같을 때만 승인해요.
- **DB 보안 규칙(RLS)** 으로 내 주문만 보이고, 관리자만 전체를 볼 수 있어요. 화면을 우회해도 막혀요.
- 테스트 환경에서는 **영수증이 실제로 발급되지 않아요** (토스 사양).

## 폴더 구조

```
*.html                 페이지
css/style.css          스타일
js/config.js           공개 설정값 (Supabase 주소·공개 키, 토스 클라이언트 키)
js/supabase.js         Supabase 연결
js/auth.js             로그인 확인, 상단 메뉴
js/format.js           금액·날짜 표시
js/pages/*.js          페이지별 동작
supabase/migrations/   DB 정의 (테이블, 보안 규칙, 주문 함수, 샘플 상품)
supabase/functions/confirm-payment/   결제 승인 Edge Function
supabase/config.jsonc  Supabase 설정 (이메일 인증 끄기 등)
.env.example           내 컴퓨터에 메모해 둘 비밀값 견본
```

---

## 1. 준비물
- [Supabase](https://supabase.com) 계정
- [토스페이먼츠 개발자센터](https://developers.tosspayments.com) 계정 (무료, 사업자등록 필요 없음)
- Node.js (`npx` 명령을 쓰기 위해) · Python 3 (로컬 서버용, macOS 기본 설치)

---

## 2. 다시 실습할 때 (이미 만든 Supabase 프로젝트를 그대로 쓰는 경우)

1. **Supabase CLI 로그인** — 브라우저가 열리면 승인
   ```bash
   cd toss_pay
   npx supabase login
   ```
2. **프로젝트가 멈춰 있으면 깨우기**
   무료 프로젝트는 한동안 안 쓰면 일시정지돼요. 사이트에서 상품이 안 뜨면
   Supabase 대시보드 → 프로젝트 → **Restore project** 를 누르고 몇 분 기다리세요.
3. **로컬에서 실행**
   ```bash
   python3 -m http.server 8000
   ```
   → http://localhost:8000 접속. (`index.html` 을 더블클릭해서 열면 동작하지 않아요)
4. 회원가입 → 상품 선택 → 결제하기 → 결제창에서 진행 → "결제가 완료되었어요" 확인

---

## 3. 처음부터 새로 만들 때 (새 Supabase 프로젝트)

> `<ref>` 는 프로젝트 고유 ID 예요. 대시보드 주소 `supabase.com/dashboard/project/<ref>` 에서 확인할 수 있어요.

1. **Supabase 프로젝트 만들기**
   대시보드에서 New project (지역: Seoul 추천). DB 비밀번호는 `.env` 에 메모해 두세요 (`cp .env.example .env`).
2. **이 폴더와 프로젝트 연결**
   ```bash
   npx supabase login
   npx supabase link <ref>
   ```
3. **DB 만들기** — 테이블, 보안 규칙, 주문 함수, 샘플 상품
   ```bash
   npx supabase db push --remote=<ref> --dry-run   # 무엇이 적용될지 미리보기
   npx supabase db push --remote=<ref> --yes
   ```
4. **이메일 인증 끄기** (가입하자마자 로그인되도록)
   대시보드 → Authentication → Sign In / Providers → Email → **Confirm email 끄기** → Save
5. **결제 승인 서버 코드 배포 + 토스 시크릿 키 등록**
   ```bash
   npx supabase functions deploy confirm-payment --use-api --remote=<ref> --yes
   npx supabase secrets set TOSS_SECRET_KEY=<토스 시크릿 키> --remote=<ref> --yes
   ```
6. **`js/config.js` 수정**
   - `SUPABASE_URL` → `https://<ref>.supabase.co`
   - `SUPABASE_ANON_KEY` → 대시보드 Project Settings → API Keys 의 **Publishable key** (`sb_publishable_…`)
   - `TOSS_CLIENT_KEY` → 토스 개발자센터의 클라이언트 키
7. **관리자 계정 만들기**
   사이트에서 `admin@admin.com` 으로 회원가입하면 관리자가 돼요. (비밀번호는 직접 정하고 따로 보관하세요)

---

## 4. 키 정리 — 무엇을 어디서 받아 어디에 넣나

| 키 | 생김새 | 받는 곳 | 넣는 곳 | GitHub에 올라가도 되나 |
|---|---|---|---|---|
| Supabase 프로젝트 주소 | `https://<ref>.supabase.co` | Supabase 대시보드 | `js/config.js` | ✅ 공개 값 |
| Supabase Publishable key | `sb_publishable_…` | Project Settings → API Keys | `js/config.js` | ✅ 공개 값 (DB 보안 규칙 안에서만 동작) |
| 토스 클라이언트 키 | `test_ck_…` | 개발자센터 → API 키 → **API 개별 연동 키** | `js/config.js` | ✅ 공개 값 |
| 토스 시크릿 키 | `test_sk_…` | 같은 곳 | Supabase Secrets (`secrets set` 명령) | ❌ 절대 안 됨 |
| Supabase Secret / service_role key | `sb_secret_…` | Project Settings → API Keys | 어디에도 넣지 않음 (Edge Function 에 자동 제공) | ❌ 절대 안 됨 |
| Supabase 액세스 토큰 | `sbp_…` | `npx supabase login` 이 자동 발급 | 내 컴퓨터 (CLI 가 보관) | ❌ 절대 안 됨 |
| DB 비밀번호 | 직접 정함 | 프로젝트 만들 때 | `.env` (메모용) | ❌ 절대 안 됨 |

- 토스 클라이언트 키와 시크릿 키는 **같은 쌍**이어야 해요 (`test_ck_` ↔ `test_sk_`).
- 결제위젯 연동 키(`test_gck_…`)로 바꾸면 결제 화면이 자동으로 "결제위젯" 방식(페이지 안에 결제수단 목록)으로 바뀌어요. 결제위젯 개인 키는 개발자센터에서 이용신청 후 받을 수 있어요.
- `test_` 로 시작하는 키로는 **실제 결제가 절대 일어나지 않아요.**

---

## 5. 실습을 끝낼 때
1. 로컬 서버 끄기: 서버를 켠 터미널에서 `Ctrl + C`
2. CLI 로그아웃: `npx supabase logout`
3. Supabase 대시보드 → Account → **Access Tokens** 에서 이번에 쓴 토큰 삭제

토큰을 지워도 사이트는 계속 동작해요. 토큰은 CLI 로 프로젝트를 관리할 때만 쓰는 열쇠예요.

---

## 6. 자주 겪는 문제

| 증상 | 원인 / 해결 |
|---|---|
| 영수증을 누르면 "해당하는 결과가 없어요" | 토스 사양상 **테스트 환경에서는 영수증이 발급되지 않아요.** 그래서 화면에 "테스트 결제"로 표시해요. 테스트 결제 내역은 토스 개발자센터에서 확인하세요. |
| 코드를 고쳤는데 화면이 그대로예요 | 브라우저가 예전 파일을 기억하는 중 → **Cmd + Shift + R** (강력 새로고침) |
| 상품이 안 뜨고 계속 "불러오는 중" | Supabase 프로젝트가 일시정지됐을 수 있어요 → 대시보드에서 Restore |
| 가입했는데 로그인이 안 돼요 | 이메일 인증이 켜져 있어요 → 3-4단계 "Confirm email 끄기" |
| 결제 후 "결제 승인에 실패했어요" | 토스 클라이언트 키와 시크릿 키가 같은 쌍인지 확인 → 시크릿 키 다시 `secrets set` |
| 내 결제 내역에 "결제대기"가 쌓여요 | 결제하기를 누를 때 주문이 먼저 만들어져요. 결제창을 닫으면 결제대기로 남아요 (정상) |
