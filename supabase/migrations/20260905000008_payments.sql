-- Wallets, transactions, payment intents, payouts
-- ============================================================================
-- All money in the platform flows through wallets + append-only transactions.
-- Payment intents are the provider-agnostic record of an external charge/refund.
-- ============================================================================

create type public.tx_type as enum (
  'fund', 'spend', 'tip', 'payout', 'refund', 'referral_credit',
  'commission', 'adjustment'
);
create type public.tx_status as enum ('pending', 'completed', 'failed', 'reversed');

create type public.payment_provider as enum ('paystack', 'flutterwave', 'stripe', 'internal');
create type public.payment_intent_status as enum (
  'pending', 'processing', 'authorized', 'captured', 'settled',
  'failed', 'refunded', 'partially_refunded', 'disputed'
);

create type public.payout_status as enum (
  'pending', 'processing', 'paid', 'failed', 'cancelled'
);

-- Wallets -------------------------------------------------------------------

create table public.wallets (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  balance_kobo  bigint not null default 0 check (balance_kobo >= 0),
  currency      public.currency not null default 'NGN',
  updated_at    timestamptz not null default now()
);

create trigger wallets_set_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();

-- Auto-create a wallet when a profile is created
create or replace function public.ensure_wallet()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.wallets (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger profiles_ensure_wallet
  after insert on public.profiles
  for each row execute function public.ensure_wallet();

-- Wallet transactions (append-only) -----------------------------------------

create table public.wallet_transactions (
  id                uuid primary key default gen_random_uuid(),
  wallet_id         uuid not null references public.wallets(user_id) on delete cascade,
  type              public.tx_type not null,
  status            public.tx_status not null default 'completed',
  amount_kobo       bigint not null check (amount_kobo > 0),
  direction         char(1) not null check (direction in ('+', '-')),
  balance_after     bigint not null,
  related_order_id  uuid references public.orders(id) on delete set null,
  related_payout_id uuid,          -- FK added after payouts table below
  related_intent_id uuid,          -- FK added after payment_intents table below
  idempotency_key   text unique,   -- client-generated
  note              text,
  created_at        timestamptz not null default now()
);

create index wallet_tx_wallet_idx on public.wallet_transactions (wallet_id, created_at desc);
create index wallet_tx_order_idx on public.wallet_transactions (related_order_id)
  where related_order_id is not null;

-- Payment intents (provider-agnostic) ---------------------------------------

create table public.payment_intents (
  id                    uuid primary key default gen_random_uuid(),
  provider              public.payment_provider not null,
  external_ref          text not null,   -- provider's reference / txn id
  user_id               uuid not null references public.profiles(id) on delete restrict,
  order_id              uuid references public.orders(id) on delete set null,
  amount_minor          bigint not null,
  currency              public.currency not null,
  status                public.payment_intent_status not null default 'pending',
  purpose               text not null,   -- 'wallet_fund', 'order_payment', 'diaspora_order'
  hosted_checkout_url   text,
  raw_metadata          jsonb,
  authorized_at         timestamptz,
  captured_at           timestamptz,
  settled_at            timestamptz,
  refunded_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (provider, external_ref)
);

create index payment_intents_user_idx on public.payment_intents (user_id, created_at desc);
create index payment_intents_order_idx on public.payment_intents (order_id) where order_id is not null;
create index payment_intents_status_idx on public.payment_intents (status)
  where status in ('pending', 'processing', 'authorized');

create trigger payment_intents_set_updated_at before update on public.payment_intents
  for each row execute function public.set_updated_at();

-- Payment events (append-only audit log) ------------------------------------

create table public.payment_events (
  id           uuid primary key default gen_random_uuid(),
  intent_id    uuid not null references public.payment_intents(id) on delete cascade,
  type         text not null,    -- 'webhook_received', 'status_changed', 'refund_initiated', etc
  from_status  public.payment_intent_status,
  to_status    public.payment_intent_status,
  provider_signature_hash text,
  raw_payload  jsonb,
  created_at   timestamptz not null default now()
);

create index payment_events_intent_idx on public.payment_events (intent_id, created_at);

-- Payouts (withdraw to bank) ------------------------------------------------

create table public.payouts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete restrict,
  amount_kobo        bigint not null check (amount_kobo > 0),
  currency           public.currency not null default 'NGN',
  provider           public.payment_provider not null default 'paystack',
  destination_bank   text not null,
  destination_account_number text not null,   -- pgsodium-encrypted
  destination_account_name text not null,
  external_ref       text,
  status             public.payout_status not null default 'pending',
  failure_reason     text,
  requested_at       timestamptz not null default now(),
  processed_at       timestamptz,
  paid_at            timestamptz,
  updated_at         timestamptz not null default now()
);

create index payouts_user_idx on public.payouts (user_id, requested_at desc);
create index payouts_status_idx on public.payouts (status)
  where status in ('pending', 'processing');

create trigger payouts_set_updated_at before update on public.payouts
  for each row execute function public.set_updated_at();

-- Wire up delayed FKs
alter table public.wallet_transactions
  add constraint wallet_tx_payout_fkey
  foreign key (related_payout_id) references public.payouts(id) on delete set null;

alter table public.wallet_transactions
  add constraint wallet_tx_intent_fkey
  foreign key (related_intent_id) references public.payment_intents(id) on delete set null;

-- RLS -----------------------------------------------------------------------

alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payment_intents enable row level security;
alter table public.payment_events enable row level security;
alter table public.payouts enable row level security;

create policy wallets_self_read on public.wallets
  for select using (user_id = auth.uid());
create policy wallets_admin_all on public.wallets
  for all using (public.has_role(auth.uid(), 'admin'));

create policy wallet_tx_self_read on public.wallet_transactions
  for select using (wallet_id = auth.uid());
create policy wallet_tx_admin_all on public.wallet_transactions
  for all using (public.has_role(auth.uid(), 'admin'));

create policy payment_intents_self_read on public.payment_intents
  for select using (user_id = auth.uid());
create policy payment_intents_admin_all on public.payment_intents
  for all using (public.has_role(auth.uid(), 'admin'));

create policy payment_events_admin_read on public.payment_events
  for select using (public.has_role(auth.uid(), 'admin'));

create policy payouts_self_read on public.payouts
  for select using (user_id = auth.uid());
create policy payouts_admin_all on public.payouts
  for all using (public.has_role(auth.uid(), 'admin'));
