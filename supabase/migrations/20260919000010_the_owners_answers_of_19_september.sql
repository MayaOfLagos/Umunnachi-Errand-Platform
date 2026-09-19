-- The owner's answers of 2026-09-19, from the decision list
-- (docs/DECISIONS.md, "The owner's answers of 19 September 2026").
--
-- Two of the twelve land in the database. The rest are either an action the
-- owner is carrying out themselves (the support number, the domain, the Termii
-- sender ID, the two names) or a rule that changes no value (the two stalls
-- stay closed until their KYC is approved).
--
-- 1. F27a/b/c — the three contact addresses are SEEDED with samples rather than
--    left empty, so every support screen and the admin sidebar draw their link
--    and can be seen working before the domain lands. They deliberately sit on
--    errand.ng, the domain nobody has bought, which is what keeps all three in
--    the "Needs the owner" panel: the panel now flags a contact on that domain
--    exactly as it flags an empty one. `scripts/ops/set-domain.mjs` moves all
--    four settings to the real domain in one command when it is bought.
--
-- 2. F37 — the owner confirmed on 2026-09-19 that 2026-09-09 really was an Eke
--    day. Until now the panel could only say that a QA admin had seeded the
--    date and nobody had checked it. The confirmation is a setting of its own,
--    not a comment in a file: emptying it puts the date back on the list, which
--    is what should happen if the market ever says otherwise.

update public.admin_settings
   set value = '"support@errand.ng"'::jsonb
 where key = 'support.email'
   and value = '""'::jsonb;

update public.admin_settings
   set value = '"ops@errand.ng"'::jsonb
 where key = 'admin.support_email'
   and value = '""'::jsonb;

update public.admin_settings
   set value = '"feedback@errand.ng"'::jsonb
 where key = 'admin.feedback_email'
   and value = '""'::jsonb;

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('market.eke_epoch_confirmed_by',
   '"Owner, 2026-09-19"'::jsonb,
   'Who confirmed with the market that market.eke_epoch_date really fell on Eke, and when. Empty means nobody has: the date then sits in the "Needs the owner" panel, because every market day and every market-day price counts from it. Clear this whenever the date changes, until somebody has checked the new one.',
   false, false)
on conflict (key) do nothing;
