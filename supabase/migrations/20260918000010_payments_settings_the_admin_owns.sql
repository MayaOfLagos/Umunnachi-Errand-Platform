-- Two payment values that lived in code become admin settings.
-- ============================================================================
-- Admin-control build, DB-1, items K7 and K8 (audit G.2 S9 and S10). The owner's
-- rule of 2026-09-18: a business value is a setting with a default equal to
-- today's behaviour, never a literal. Nothing changes for anyone until an admin
-- changes one of these.
--
-- K7 `payments.fallback_email_domain` (private). Paystack refuses to start a
--    payment without an email address, and most Errand customers, stalls and
--    riders sign in by phone. `payments-checkout` and `billing-checkout` have
--    been building `customer-<id>@errand.ng` / `vendor-…` / `runner-…` for them
--    with the domain written into the code (payments-checkout/index.ts:380,
--    billing-checkout/index.ts:118). They read this setting instead from the
--    deploy that follows this migration. Default `errand.ng`: today's value,
--    and a placeholder -- no domain has been bought (audit F49). An empty value
--    is honoured: nobody without an email of their own can then pay by card,
--    and the functions say which setting to fill rather than inventing an
--    address.
--
-- K8 `payments.topup_presets_kobo` (public). The quick amounts on the wallet
--    top-up drawer, today a constant in the customer app
--    (`top-up-drawer.tsx:27`: ₦1,000 / ₦2,000 / ₦5,000 / ₦10,000). The row
--    only; the customer app reads it in wave B (W7), dropping any amount below
--    `payments.min_topup_kobo`. `[]` is honoured: no quick amounts.
--
-- Rows are inserted only if absent, so re-running this changes nothing and an
-- admin's value is never overwritten.
-- ============================================================================

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('payments.fallback_email_domain',
   '"errand.ng"'::jsonb,
   'The email domain Errand gives Paystack for someone who has no usable email address of their own '
   || '(most customers, stalls and riders sign in by phone). Paystack will not start a card or '
   || 'transfer payment without an email, so their payment uses customer-<id>@<this domain> '
   || '(vendor-… or runner-… for a plan). Paystack sends its receipts there, so set it to a domain '
   || 'Errand owns. errand.ng is a placeholder: no domain has been bought yet. Leave it empty and '
   || 'anyone without an email of their own cannot pay by card or transfer until it is filled in.',
   false, false),
  ('payments.topup_presets_kobo',
   '[100000, 200000, 500000, 1000000]'::jsonb,
   'The quick amounts offered when a customer tops up their Errand wallet, in kobo '
   || '(today ₦1,000, ₦2,000, ₦5,000 and ₦10,000). An amount below the smallest top-up '
   || '(payments.min_topup_kobo) is not offered. An empty list offers no quick amounts and the '
   || 'customer types the amount.',
   true, false)
on conflict (key) do nothing;
