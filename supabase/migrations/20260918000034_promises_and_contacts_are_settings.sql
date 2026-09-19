-- Admin-control build, P7 and P8 (audit S8, M3 rows, A-S1, A-S2, A-S3, A-A2,
-- DB-S1; owner decision 3).
--
-- Three promises and three contacts stop being literals.
--
-- 1. auth.otp_sms_template — the sign-in SMS. Every person who signs in reads
--    it, and it states an expiry ("5 minutes") that is really Supabase Auth
--    configuration, so it must be editable without a deploy. {code} is replaced
--    with the one-time code. Read by the send-sms hook, which falls back to
--    this same text if the settings read fails: an OTP must never fail to send
--    because a row could not be read.
--
-- 2. support.response_time_text — "Our ops team responds in under 5 minutes",
--    shown on the customer home screen at every hour of the day and night. The
--    default is today's text; emptying it hides the line rather than promising
--    something quieter (F31: ops cannot staff a promise yet — that is the
--    owner's call, and now it is one they can make).
--
-- 3. kyc.review_turnaround_text — "a working day", the turnaround seven stall
--    and rider screens promise.
--
-- 4. The contacts (decision 3). admin.support_email and admin.feedback_email
--    replace mailto:ops@errand.ng and mailto:feedback@errand.ng in the admin
--    sidebar, and support.email is the public one for the three support pages.
--    All three ship EMPTY, because no domain has been bought: an empty contact
--    setting hides its link rather than drawing one that bounces. The owner
--    fills them in when the domain exists (F49).

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('auth.otp_sms_template',
   '"Ndeewo! Your Errand code is {code}. It expires in 5 minutes. Do not share this code with anyone."'::jsonb,
   'The sign-in SMS, exactly as it is sent. {code} is replaced with the one-time code; nothing else is substituted. Keep it short — one SMS is 160 characters and Termii charges by the page. The expiry it mentions is set in Supabase Auth, so change both together.',
   false, false),
  ('support.response_time_text',
   '"Our ops team responds in under 5 minutes."'::jsonb,
   'The reply-time line on the customer home screen and support page. Leave it empty and no promise is shown at all, which is the honest setting until support is staffed around the clock.',
   true, false),
  ('kyc.review_turnaround_text',
   '"a working day"'::jsonb,
   'How long a stall or rider is told a document review takes, as a phrase that finishes "usually takes ...". Empty removes the promise from those screens.',
   true, false),
  ('support.email',
   '""'::jsonb,
   'The email address customers, stalls and riders are given on the support pages. Empty (as it ships) means no email option is shown at all — better than an address that bounces. Fill it in when the domain exists.',
   true, false),
  ('admin.support_email',
   '""'::jsonb,
   'Where the Support link in the admin sidebar writes to. Empty (as it ships) hides the link. This is for the people running Errand, not for customers.',
   false, false),
  ('admin.feedback_email',
   '""'::jsonb,
   'Where the Feedback link in the admin sidebar writes to. Empty (as it ships) hides the link.',
   false, false)
on conflict (key) do nothing;
