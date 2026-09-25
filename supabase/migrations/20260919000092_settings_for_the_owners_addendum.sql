-- Owner-answers build — settings for the owner's addendum (owner answers F30, F38, F39, F40, F45).
--
-- Items E2–E6 from docs/owner-answers-build/03-CONTRACT-ADDENDUM.md:
--   E2 (F30): support.runner_phone, support.open, support.close
--   E3 (F38): hours.enforce_platform_hours
--   E4 (F39): catalogue.track_stock
--   E5 (F40): onboarding.self_serve_enabled
--   E6 (F45): orders.tip_default_kobo
--
-- Every setting defaults to today's behaviour:
--   - support.runner_phone is empty (riders use the shared support phone)
--   - support.open and close are empty (phone support is always available)
--   - hours.enforce_platform_hours is false (hours are informational only)
--   - catalogue.track_stock is false (stock is not decremented)
--   - onboarding.self_serve_enabled is false (applicants apply via WhatsApp/phone)
--   - orders.tip_default_kobo is 0 (nothing preselected in the tip picker)

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('support.runner_phone', '""'::jsonb,
   'A dedicated phone number for riders to call for support. When empty, riders are shown the shared support phone (support.phone).',
   true, false),
  ('support.open', '""'::jsonb,
   'When customer and rider phone support opens, in HH:MM format (e.g. 08:00) in the platform timezone. Empty means support hours are not bounded and Call is always shown.',
   true, false),
  ('support.close', '""'::jsonb,
   'When customer and rider phone support closes, in HH:MM format (e.g. 20:00) in the platform timezone. Empty means support hours are not bounded and Call is always shown.',
   true, false),
  ('hours.enforce_platform_hours', 'false'::jsonb,
   'Whether the platform operating hours are enforced at checkout. When false (default), platform hours are informational only.',
   true, false),
  ('catalogue.track_stock', 'false'::jsonb,
   'Whether catalogue item stock is decremented at checkout and restored on cancellation or refund. When false (default), stock is only checked at checkout and never decremented.',
   true, false),
  ('onboarding.self_serve_enabled', 'false'::jsonb,
   'Whether self-serve stall onboarding is open to anyone. When false (default), new stalls and riders apply by contacting Errand ops via phone or WhatsApp.',
   true, false),
  ('orders.tip_default_kobo', '0'::jsonb,
   'The default tip amount preselected at customer checkout, in kobo. 0 (default) means no tip is preselected.',
   true, false)
on conflict (key) do nothing;
