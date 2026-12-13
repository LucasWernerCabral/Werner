-- Travessia — esquema principal
-- Dinheiro sempre em centavos (bigint) + moeda ISO 4217. Nunca ponto flutuante.

create extension if not exists pgcrypto;
create schema if not exists app;

-- ───────────────────────── Tipos ─────────────────────────
create type app_role as enum ('student', 'partner', 'admin');
create type consent_kind as enum ('terms', 'privacy', 'marketing');
create type favorite_kind as enum ('school', 'course', 'city');
create type partner_category as enum ('school', 'financial', 'fx', 'airline', 'telecom', 'insurance', 'transfer', 'visa', 'other');
create type partner_status as enum ('pending', 'approved', 'blocked');
create type member_role as enum ('owner', 'editor', 'viewer');
create type document_status as enum ('pending', 'verified', 'rejected');
create type exchange_type as enum ('idiomas', 'trabalho_estudo', 'high_school', 'graduacao', 'pos', 'ferias');
create type accommodation_type as enum ('homestay', 'residence', 'apartment');
create type fee_per as enum ('once', 'week');
create type offer_category as enum ('fx', 'telecom', 'insurance', 'transfer', 'visa');
create type plan_status as enum ('draft', 'ready', 'ordered', 'archived');
create type plan_item_kind as enum ('course', 'accommodation', 'fee', 'flight', 'fx', 'telecom', 'addon');
create type financing_status as enum ('draft', 'submitted', 'in_analysis', 'approved', 'rejected', 'cancelled', 'expired');
create type order_status as enum ('pending_payment', 'paid', 'cancelled');
create type supplier_status as enum ('pending', 'confirmed', 'cancelled');
create type payment_method as enum ('pix', 'card', 'financing');
create type payment_status as enum ('pending', 'authorized', 'failed', 'refunded');
create type split_role as enum ('supplier', 'platform');
create type commission_status as enum ('pending', 'available', 'paid_out', 'reversed');
create type payout_status as enum ('scheduled', 'processing', 'paid', 'failed');
create type refund_status as enum ('requested', 'approved', 'paid', 'rejected');
create type ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');

create domain currency_code as char(3) check (value ~ '^[A-Z]{3}$');
create domain cents as bigint check (value >= 0);

-- ───────────────────────── Identidade e acesso ─────────────────────────
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 120),
  email text not null,
  phone text,
  country_of_origin char(2) not null default 'BR',
  home_airport char(3),
  interests exchange_type[] not null default '{}',
  preferred_city_ids text[] not null default '{}',
  onboarding_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table user_roles (
  user_id uuid not null references profiles (id) on delete cascade,
  role app_role not null,
  primary key (user_id, role)
);

create table consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  kind consent_kind not null,
  version text not null,
  granted boolean not null,
  at timestamptz not null default now(),
  ip inet
);
create index consents_user_idx on consents (user_id, kind, at desc);

create table favorites (
  user_id uuid not null references profiles (id) on delete cascade,
  kind favorite_kind not null,
  ref_id text not null,
  at timestamptz not null default now(),
  primary key (user_id, kind, ref_id)
);

create table search_history (
  id text primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  label text not null,
  filters jsonb not null default '{}',
  at timestamptz not null default now()
);
create index search_history_user_idx on search_history (user_id, at desc);

-- ───────────────────────── Parceiros e comissões ─────────────────────────
create table partners (
  id text primary key,
  name text not null,
  legal_name text not null,
  tax_id text not null unique,
  category partner_category not null,
  status partner_status not null default 'pending',
  country char(2) not null,
  commission_bps integer not null default 0 check (commission_bps between 0 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table partner_members (
  partner_id text not null references partners (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role member_role not null default 'editor',
  primary key (partner_id, user_id)
);

create table commission_agreements (
  id bigint generated always as identity primary key,
  partner_id text not null references partners (id) on delete cascade,
  category partner_category not null,
  commission_bps integer not null check (commission_bps between 0 and 5000),
  valid_from date not null,
  valid_to date,
  check (valid_to is null or valid_to > valid_from)
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null check (owner_type in ('partner', 'profile', 'order')),
  owner_id text not null,
  kind text not null,
  storage_path text not null,
  status document_status not null default 'pending',
  created_at timestamptz not null default now()
);
create index documents_owner_idx on documents (owner_type, owner_id);

-- ───────────────────────── Catálogo ─────────────────────────
create table countries (
  code char(2) primary key,
  name text not null,
  currency currency_code not null,
  flag text not null
);

create table cities (
  id text primary key,
  country_code char(2) not null references countries (code),
  name text not null,
  timezone text not null,
  airport char(3) not null,
  tagline text not null default '',
  art jsonb not null,
  weekly_living_amount cents not null,
  weekly_living_currency currency_code not null,
  popular boolean not null default false
);

create table cancellation_policies (
  id text primary key,
  partner_id text references partners (id) on delete cascade,
  title text not null,
  summary text not null,
  rules jsonb not null default '[]'
);

create table schools (
  id text primary key,
  partner_id text not null references partners (id) on delete cascade,
  city_id text not null references cities (id),
  name text not null,
  monogram text not null,
  color text not null,
  description text not null,
  address text not null,
  founded integer,
  students_per_class integer check (students_per_class > 0),
  nationalities integer,
  included text[] not null default '{}',
  accreditations text[] not null default '{}',
  featured boolean not null default false,
  policy_id text not null references cancellation_policies (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index schools_city_idx on schools (city_id) where active;

create table courses (
  id text primary key,
  school_id text not null references schools (id) on delete cascade,
  name text not null,
  type exchange_type not null,
  language text not null,
  lessons_per_week integer not null check (lessons_per_week > 0),
  hours_per_week numeric(4, 1) not null check (hours_per_week > 0),
  min_level text not null,
  min_weeks integer not null check (min_weeks >= 1),
  max_weeks integer not null,
  schedule text not null,
  description text not null,
  highlights text[] not null default '{}',
  work_rights boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_weeks >= min_weeks)
);
create index courses_school_idx on courses (school_id) where active;

create table course_prices (
  id bigint generated always as identity primary key,
  course_id text not null references courses (id) on delete cascade,
  from_weeks integer not null check (from_weeks >= 1),
  to_weeks integer not null,
  weekly_amount cents not null,
  currency currency_code not null,
  valid_from date not null default current_date,
  valid_to date,
  check (to_weeks >= from_weeks)
);
create index course_prices_course_idx on course_prices (course_id);

create table course_start_dates (
  id text primary key,
  course_id text not null references courses (id) on delete cascade,
  start_date date not null,
  seats_total integer not null check (seats_total >= 0),
  seats_taken integer not null default 0,
  check (seats_taken >= 0 and seats_taken <= seats_total)
);
create index course_start_dates_course_idx on course_start_dates (course_id, start_date);

create table accommodations (
  id text primary key,
  school_id text not null references schools (id) on delete cascade,
  type accommodation_type not null,
  name text not null,
  room text not null check (room in ('individual', 'compartilhado')),
  meals text not null,
  weekly_amount cents not null,
  currency currency_code not null,
  distance_min integer not null default 0,
  placement_fee_amount cents not null default 0,
  active boolean not null default true
);

create table school_fees (
  id text primary key,
  school_id text not null references schools (id) on delete cascade,
  label text not null,
  amount cents not null,
  currency currency_code not null,
  per fee_per not null default 'once',
  mandatory boolean not null default true
);

create table service_offers (
  id text primary key,
  partner_id text not null references partners (id) on delete cascade,
  category offer_category not null,
  title text not null,
  description text not null,
  countries text[] not null default '{*}',
  price_amount cents,
  price_currency currency_code,
  per fee_per,
  details jsonb not null default '{}',
  policy_id text not null references cancellation_policies (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((price_amount is null) = (price_currency is null)),
  check (category = 'fx' or price_amount is not null)
);
create index service_offers_category_idx on service_offers (category) where active;

create table lenders (
  partner_id text primary key references partners (id) on delete cascade,
  name text not null,
  rates jsonb not null,
  min_installments integer not null check (min_installments >= 1),
  max_installments integer not null,
  tac_brl cents not null default 0,
  min_down_pct numeric(5, 4) not null default 0 check (min_down_pct between 0 and 1),
  max_amount_brl cents not null,
  max_income_commitment numeric(5, 4) not null check (max_income_commitment between 0 and 1),
  check (max_installments >= min_installments)
);

create table airlines (
  code char(3) primary key,
  name text not null,
  partner_id text not null references partners (id) on delete cascade,
  accepts_miles boolean not null default false,
  miles_program text
);

create table airports (
  code char(3) primary key,
  city text not null,
  country char(2) not null,
  name text not null
);

create table fx_reference_rates (
  currency currency_code not null,
  rate numeric(12, 6) not null check (rate > 0),
  as_of timestamptz not null default now(),
  source text not null,
  is_demo boolean not null default true,
  primary key (currency, as_of)
);

-- ───────────────────────── Planejamento ─────────────────────────
create table plans (
  id text primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  status plan_status not null default 'draft',
  selections jsonb not null default '{"addonIds": [], "skipped": []}',
  total_brl cents not null default 0,
  priced_at timestamptz not null default now(),
  order_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plans_user_idx on plans (user_id, updated_at desc);

create table plan_items (
  plan_id text not null references plans (id) on delete cascade,
  id text not null,
  position integer not null,
  kind plan_item_kind not null,
  step text not null,
  title text not null,
  detail text not null default '',
  partner_id text not null references partners (id),
  partner_name text not null,
  original_amount cents not null,
  original_currency currency_code not null,
  fx_rate numeric(12, 6) not null check (fx_rate > 0),
  total_brl cents not null,
  expires_at timestamptz,
  policy_id text references cancellation_policies (id),
  primary key (plan_id, id)
);

create table quotes (
  id text primary key,
  kind text not null check (kind in ('flight', 'fx', 'telecom')),
  provider text not null,
  params jsonb not null,
  result jsonb not null,
  quoted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  is_demo boolean not null default true
);
create index quotes_expiry_idx on quotes (expires_at);

-- ───────────────────────── Financiamento ─────────────────────────
create table financing_requests (
  id text primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  plan_id text not null references plans (id) on delete cascade,
  plan_name text not null,
  total_brl cents not null check (total_brl > 0),
  down_brl cents not null,
  installments integer not null check (installments between 1 and 60),
  declared_income_brl cents not null,
  cpf_masked text not null,
  chosen_proposal_id text,
  status financing_status not null default 'draft',
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  is_demo boolean not null default true,
  check (down_brl < total_brl)
);
create index financing_requests_user_idx on financing_requests (user_id, created_at desc);

create table credit_proposals (
  request_id text not null references financing_requests (id) on delete cascade,
  id text not null,
  lender_id text not null references partners (id),
  lender_name text not null,
  eligible boolean not null,
  ineligible_reason text,
  installments integer not null,
  monthly_rate numeric(8, 6) not null,
  installment_brl cents not null,
  tac_brl cents not null,
  financed_brl cents not null,
  total_paid_brl cents not null,
  cet_monthly numeric(12, 10) not null,
  cet_annual numeric(12, 10) not null,
  is_demo boolean not null default true,
  primary key (request_id, id)
);

create table financing_events (
  id bigint generated always as identity primary key,
  request_id text not null references financing_requests (id) on delete cascade,
  status financing_status not null,
  at timestamptz not null default now(),
  note text not null
);
create index financing_events_request_idx on financing_events (request_id, at);

-- ───────────────────────── Pedidos e pagamentos ─────────────────────────
create table orders (
  id text primary key,
  code text not null unique,
  user_id uuid references profiles (id) on delete set null,
  plan_id text references plans (id) on delete set null,
  plan_name text not null,
  status order_status not null default 'pending_payment',
  total_brl cents not null,
  financing_request_id text references financing_requests (id) on delete set null,
  terms_version text not null,
  accepted_at timestamptz not null,
  created_at timestamptz not null default now(),
  is_test boolean not null default true
);
create index orders_user_idx on orders (user_id, created_at desc);

create table order_items (
  id text primary key,
  order_id text not null references orders (id) on delete cascade,
  position integer not null,
  plan_item_id text not null,
  kind plan_item_kind not null,
  title text not null,
  detail text not null default '',
  partner_id text not null references partners (id),
  partner_name text not null,
  total_brl cents not null,
  commission_bps integer not null check (commission_bps between 0 and 5000),
  commission_brl cents not null,
  supplier_brl cents not null,
  supplier_status supplier_status not null default 'pending',
  policy_id text references cancellation_policies (id),
  check (commission_brl + supplier_brl = total_brl)
);
create index order_items_partner_idx on order_items (partner_id);

create table payments (
  id text primary key,
  order_id text not null unique references orders (id) on delete cascade,
  provider text not null,
  method payment_method not null,
  status payment_status not null default 'pending',
  charge_brl cents not null,
  financed_brl cents not null default 0,
  pix_code text,
  created_at timestamptz not null default now(),
  authorized_at timestamptz,
  is_test boolean not null default true
);

create table payment_splits (
  id bigint generated always as identity primary key,
  payment_id text not null references payments (id) on delete cascade,
  recipient_id text not null,
  recipient_name text not null,
  role split_role not null,
  amount_brl cents not null
);

create table payouts (
  id text primary key,
  partner_id text not null references partners (id),
  period_start date not null,
  period_end date not null,
  amount_brl cents not null,
  status payout_status not null default 'scheduled',
  provider_transfer_id text,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table commissions (
  id bigint generated always as identity primary key,
  order_item_id text not null unique references order_items (id) on delete cascade,
  partner_id text not null references partners (id),
  amount_brl cents not null,
  status commission_status not null default 'pending',
  payout_id text references payouts (id),
  created_at timestamptz not null default now()
);
create index commissions_partner_idx on commissions (partner_id, status);

create table refunds (
  id text primary key,
  payment_id text not null references payments (id),
  order_item_id text references order_items (id),
  amount_brl cents not null check (amount_brl > 0),
  reason text not null,
  status refund_status not null default 'requested',
  created_at timestamptz not null default now()
);

-- ───────────────────────── Operação ─────────────────────────
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

create table support_tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  subject text not null,
  body text not null,
  status ticket_status not null default 'open',
  assignee uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id text not null,
  action text not null,
  entity text not null,
  entity_id text not null,
  data jsonb,
  ip inet,
  at timestamptz not null default now()
);
create index audit_logs_entity_idx on audit_logs (entity, entity_id);
create index audit_logs_at_idx on audit_logs (at desc);
