-- Owner answer F31 (2026-09-19): Errand promises no time for support replies or
-- document reviews until somebody is staffed to keep the promise.
--
-- Two promises are live today and neither is staffed:
--   support.response_time_text   "Our ops team responds in under 5 minutes."
--                                — shown on the customer home rail and the three
--                                  support pages
--   kyc.review_turnaround_text   "a working day"
--                                — shown to every stall and rider waiting on KYC
--
-- Both settings were built to be emptiable, and every surface hides its line
-- when the value is empty (admin-control P7/W6). So the answer is a value, not
-- a code change: empty them. Putting either promise back is one edit in
-- Settings -> Support & brand the day ops can keep it.
--
-- Supervisor migration, outside both wave-A agents' ranges (…020-029 Refunds,
-- …030-049 Plans-Guards).

update public.admin_settings
   set value = '""'::jsonb
 where key = 'support.response_time_text'
   and value <> '""'::jsonb;

update public.admin_settings
   set value = '""'::jsonb
 where key = 'kyc.review_turnaround_text'
   and value <> '""'::jsonb;
