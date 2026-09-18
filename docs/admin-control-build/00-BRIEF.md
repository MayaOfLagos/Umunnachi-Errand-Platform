# Admin-control build — brief

**Owner principle, 2026-09-18:** the admin has total control. A decision that
belongs to the business — an amount, a percentage, a limit, a timeout, a
contact, what a plan includes — is an admin setting with a safe default, never a
value written into code. Changing it must never need a developer.

## Owner decisions, 2026-09-18

1. **Referral over the cap.** When a referrer has reached
   `referral.max_earnings_per_user_kobo`, the invited friend **still receives
   their welcome bonus**; only the referrer's reward is withheld. The bonus
   amount is the admin setting `referral.reward_invitee_kobo`, never a number in
   code. (Today both sides are withheld — `settle__referral`, fix-first Q20.)
2. **The referral programme is set up by the admin.** Every knob — whether the
   programme is on, both rewards, the qualifying minimum order, the per-referrer
   cap, and anything else the programme depends on — is editable in admin, in
   one place, with plain labels; the customer app follows it (a programme that is
   off hides the share card and refuses a code).
3. **Support contacts are admin settings.** The ops email and the feedback email
   (today hard-coded `mailto:ops@errand.ng` and `mailto:feedback@errand.ng` in
   the admin sidebar — no domain has been bought) become settings; a link whose
   setting is empty is not drawn. The support phone and WhatsApp are already
   settings (`support.phone`, `support.whatsapp`); the owner sets the real
   number there.
4. **Plans are admin-defined.** What each plan includes — featured listing
   among it — its price and its commission are set by the admin, for vendor and
   runner plans alike, and the admin can grant or withdraw any feature for one
   stall or one rider regardless of their plan. Nothing about plan contents is
   decided in code.
5. **Everything else of the same kind.** Business values still fixed in code
   move into settings with a default equal to today's behaviour, so nothing
   changes until the admin changes it.

## How this build runs

1. **Audit** (running now, read-only): `01-AUDIT.md` — every hard-coded business
   value in the database functions, edge functions and the five apps; what admin
   can and cannot configure today for referrals, plans and features, and support
   contacts; and every owner decision still open in the project's documents.
2. **Contract** (supervisor, after the audit): the items to build, chosen from
   the audit.
3. **Build** (after the cancel-split build merges): agents make the chosen
   values admin-editable.

No customer plan exists today (plans are for stalls and riders). A paid plan for
customers would be a new product, not a setting, and is not part of this build.
