-- =====================================================================
-- 굿즈샵 DB 스키마
-- 적용: npx supabase db push --remote=<ref>  (또는 SQL Editor 에 전체 붙여넣기)
-- 여러 번 실행해도 안전하도록(idempotent) 작성되어 있습니다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 상품 테이블
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id          bigint generated always as identity primary key,
  name        text    not null,
  description text    not null default '',
  price       integer not null check (price > 0),   -- 원(KRW) 단위
  image_url   text,
  created_at  timestamptz not null default now()
);

alter table public.products enable row level security;

-- 상품은 로그인하지 않아도 누구나 볼 수 있음
drop policy if exists "products are viewable by everyone" on public.products;
create policy "products are viewable by everyone"
  on public.products for select
  using (true);

-- ---------------------------------------------------------------------
-- 2. 주문(결제) 테이블
-- ---------------------------------------------------------------------
create table if not exists public.orders (
  id           uuid primary key default gen_random_uuid(),
  order_id     text not null unique,                    -- 토스에 넘기는 주문번호
  user_id      uuid not null references auth.users(id) on delete cascade,
  user_email   text not null,
  product_id   bigint not null references public.products(id),
  product_name text not null,
  quantity     integer not null check (quantity between 1 and 99),
  amount       integer not null check (amount > 0),     -- 서버(DB)가 계산한 결제 금액
  status       text not null default 'pending'
               check (status in ('pending', 'paid', 'failed')),
  payment_key  text,                                    -- 토스가 발급한 결제 고유키
  method       text,                                    -- 결제수단 (카드, 간편결제 등)
  receipt_url  text,                                    -- 토스 영수증 링크
  fail_reason  text,
  approved_at  timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists orders_user_id_idx on public.orders(user_id);
create index if not exists orders_created_at_idx on public.orders(created_at desc);

alter table public.orders enable row level security;

-- ---------------------------------------------------------------------
-- 3. 관리자 판별 함수
--    로그인 토큰(JWT)에 들어있는 이메일이 admin@admin.com 이면 관리자
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'admin@admin.com';
$$;

-- 본인 주문 또는 관리자만 조회 가능
drop policy if exists "users see own orders, admin sees all" on public.orders;
create policy "users see own orders, admin sees all"
  on public.orders for select
  using (user_id = auth.uid() or public.is_admin());

-- insert / update / delete 정책은 일부러 만들지 않음
--   → 브라우저에서 직접 주문을 쓰거나 status 를 'paid' 로 바꿀 수 없음
--   → 주문 생성: 아래 create_order() 함수(security definer)만 가능
--   → 결제 완료 처리: Edge Function(service role 키)만 가능

-- ---------------------------------------------------------------------
-- 4. 주문 생성 함수 (RPC)
--    금액은 브라우저가 보낸 값이 아니라 DB 의 상품 가격으로 계산 → 금액 조작 방지
-- ---------------------------------------------------------------------
create or replace function public.create_order(p_product_id bigint, p_quantity integer)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id  uuid := auth.uid();
  v_email    text := auth.jwt() ->> 'email';
  v_product  public.products;
  v_order_id text;
  v_amount   integer;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception '수량은 1~99 사이여야 합니다.';
  end if;

  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception '존재하지 않는 상품입니다.';
  end if;

  v_amount   := v_product.price * p_quantity;
  -- 토스 주문번호 규칙: 6~64자, 영문/숫자/-/_/= 만 허용
  v_order_id := 'ORD_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.orders (order_id, user_id, user_email, product_id, product_name, quantity, amount)
  values (v_order_id, v_user_id, coalesce(v_email, ''), v_product.id, v_product.name, p_quantity, v_amount);

  return json_build_object(
    'order_id',   v_order_id,
    'amount',     v_amount,
    'order_name', case when p_quantity > 1
                       then v_product.name || ' x ' || p_quantity
                       else v_product.name end
  );
end;
$$;

revoke all on function public.create_order(bigint, integer) from public, anon;
grant execute on function public.create_order(bigint, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 5. 샘플 굿즈 (상품이 하나도 없을 때만 넣음)
-- ---------------------------------------------------------------------
insert into public.products (name, description, price, image_url)
select * from (values
  ('로고 머그컵',      '매일 쓰기 좋은 350ml 세라믹 머그컵',          12000, 'https://picsum.photos/seed/mug/600/600'),
  ('에코백',          '튼튼한 캔버스 소재의 데일리 에코백',          18000, 'https://picsum.photos/seed/bag/600/600'),
  ('스티커 팩',        '방수 비닐 스티커 10종 세트',                  5000, 'https://picsum.photos/seed/sticker/600/600'),
  ('오버핏 티셔츠',    '코튼 100% 오버핏 반팔 티셔츠 (프리사이즈)',    29000, 'https://picsum.photos/seed/tshirt/600/600'),
  ('아크릴 키링',      '양면 인쇄 아크릴 키링',                        8000, 'https://picsum.photos/seed/keyring/600/600'),
  ('엽서 세트',        '일러스트 엽서 6장 세트',                       7000, 'https://picsum.photos/seed/postcard/600/600')
) as seed(name, description, price, image_url)
where not exists (select 1 from public.products);
