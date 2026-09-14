# Care build — requests to the supervisor

One entry per request: date, agent, the frozen thing you need changed, what
and why. The supervisor answers inline under it.

## 2026-09-14 — customer agent — the invitee cannot read who invited them

**Frozen thing:** `01-CONTRACT.md` §5b, and `profiles_self_read` in
`20260905000004_rls_baseline.sql`.

**What I need:** a way for an invitee to read the display name of the person
whose code they used — either a `referrer_name` on something durable (a
`customer_my_referral()` RPC, or a `security definer` view over `referrals`
that joins `profiles`), or a column on `referrals` written at apply time.

**Why:** the task file asks the profile to settle into "Invited by Ifeoma ·
₦500 lands after your first order of ₦1,000 or more". `customer_apply_referral_code`
returns `referrer_name` once, in the drawer, and nothing durable holds it:
`profiles_self_read` is `id = auth.uid()`, so a reload has no way to name the
referrer again. Shipped meanwhile as "Invited with IFEOMA42 · …" — the code is
minted from the referrer's first name, so it is not a stranger's string, but it
is not the sentence that was asked for. `lib/referral.ts` `getInvitedBy()` has
the field (`referrerName`) already and returns null; one query change fills it.

**Not blocking.** The entry, the apply, the refusals and the quiet line all work
without it.
