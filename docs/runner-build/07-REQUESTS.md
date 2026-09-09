# Requests — runner build

You need a change in a file you do not own. Append a block. The owner edits only
`Status` and `Answer`.

Statuses: `open` · `in progress` · `done (<migration|commit>)` · `declined (<why>)`

```
### R-<n> · <from> → <to> · <short title>
Need:
Why:
Blocking: yes | no
Status: open
Answer:
```

If it is not blocking, say what you are shipping against meanwhile and carry on.

---

### R-1 · Chinelo → @main · Two edits to the frozen `apps/runner-pwa/src/middleware.ts` for the PWA
Need: the file is frozen for me, so please apply both of these. They are the two
traps `03-CONTRACT.md` §7 names, and they are the difference between the service
worker registering and silently failing.

1. Exclude the worker from the matcher, so `/sw.js` is served as a file and not
   as a 307 to `/login`. A worker served as a redirect fails registration outright
   and the browser reports nothing useful:

   ```diff
   -  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
   +  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/).*)'],
   ```

2. Add `/offline` to `publicPaths`, so the precached offline screen is reachable
   without a session. `updateSession` defaults to `['/login', '/auth']`, so today
   `/offline` is gated and the fetch that precaches it at install time stores a
   redirect to `/login` instead of the page:

   ```diff
   -  return updateSession(request, { requireRole: 'runner' });
   +  return updateSession(request, {
   +    requireRole: 'runner',
   +    publicPaths: ['/login', '/auth', '/offline'],
   +  });
   ```

Why: without (1) the worker never installs in production; without (2) a rider who
loses signal sees the sign-in page from cache instead of our offline screen — and
because the worker precaches at install time, the wrong bytes get stored durably.

Blocking: no. Everything else — manifest, `sw.js`, the offline route, the
registration component — ships without them, and the app is fully functional with
the worker inert. I am shipping against the current middleware and have verified
the offline screen renders on its own; I cannot verify the registered-worker path
end to end until these two lines land. Please re-verify after applying.

### R-1 · Obiora → main · Gateway rate limiting for the pickup code and delivery OTP
Need: a request-rate limit at the Supabase API gateway (or in `runnerAction()`) on
`runner_confirm_pickup` / `runner_confirm_delivery`, keyed by user.
Why: the pickup code is 4 digits — 10,000 guesses. The database cannot throttle this
properly on its own: PostgREST runs each RPC in one transaction, so an audit row
written just before the rejection is rolled back with it and can never be counted.
`runner__guard_attempts` therefore counts rows the client posts through
`runner_log_event` in a separate transaction, which throttles an honest client and
gives support a real trail, but does nothing against a hostile one. The exposure is
low (the caller must already be `orders.runner_id` for that specific order, and the
vendor sees the order still sitting there), so this is hardening, not a hole.
Blocking: no — shipping the client-cooperative guard rail, documented as such in the
migration header and in 08-FINDINGS.
Status: open
Answer:

### R-2 · Obiora → main · `pnpm exec prettier --check "scripts/**/*.mjs"` is red on main
Need: either a `.prettierignore` entry for `scripts/seed-demo.mjs` and
`scripts/create-admin.mjs`, or drop that command from the quality gate.
Why: two independent causes, both pre-existing. (a) `core.autocrlf=true` on this
machine checks every file out with CRLF while Prettier defaults to `endOfLine: lf`,
so all 5 scripts fail on line endings alone — `--end-of-line auto` fixes 3 of them.
(b) `seed-demo.mjs` and `create-admin.mjs` are genuinely unformatted and always have
been; running `--write` on the seed is a 3,040-line diff that destroys the dense
one-line data tables the file is readable because of.
Blocking: no — I am not reformatting either file, and I am writing my own seed
additions in Prettier shape so neither gets worse.
Status: open
Answer:

### R-3 · Ifeanyi → Chinelo · `RAISE_MESSAGES` is missing every real payout/bank code
Need: the pre-written copy in `RAISE_MESSAGES` for payouts/bank accounts uses
codes that do not match what `20260909000003_runner_money.sql` actually
raises. Please add (or let me add) these — happy to send a diff instead if
that is faster for you:

```
amount_below_minimum   (detail = the minimum in kobo)
  → "Payouts start at {money}." (mirrors the existing payout_too_small copy)
payout_in_progress     (detail = how many are open)
  → "You already have a payout on the way. Wait for it to arrive, or cancel it first."
wrong_state            (detail = the payout's current status)
  → "That payout can no longer be cancelled — it has already moved on."
bank_account_exists
  → "You already have that account saved."
too_many_bank_accounts (detail = the max, 5)
  → "You can save up to {detail} accounts. Remove one before adding another."
invalid_bank_code
  → "Pick your bank from the list."
invalid_account_name   (detail = the max length)
  → "That name is too long."
```
Why: the codes I need are `amount_below_minimum`, `bank_account_not_found`,
`bank_account_unverified`, `payout_in_progress`, `insufficient_funds`,
`payout_not_found`, `wrong_state`, `bank_account_exists`,
`too_many_bank_accounts`, `invalid_account_number`, `invalid_bank_code`,
`invalid_account_name` (from `runner_add_bank_account` /
`runner_request_payout` / `runner_cancel_payout`'s own comments). Four of
those already have a line (`bank_account_not_found`, `bank_account_unverified`,
`insufficient_funds`, `payout_not_found`), but the other seven either have no
line or a line under a code name the RPCs never actually raise
(`payout_too_small`, `payout_already_open`, `payout_not_cancellable`,
`invalid_bank`, `last_bank_account` — none of these strings appear in the
money migration).
Blocking: no — the fallback humanises unknown codes ("Amount below minimum.",
"Too many bank accounts.", etc.), which is not wrong, just terser than the
sentences above. I validate every one of these client-side first, so a rider
should rarely see the raw RPC rejection at all; this only reads worse on the
rare double-submit or two-tabs race.
### R-3 · Ngozika → @Chinelo · A few RAISE_MESSAGES codes for profile/KYC/preferences are missing or mismatched
Need: these entries in `RAISE_MESSAGES` (`lib/raise-translation.ts`):
- `invalid_plate` should be `invalid_plate_number` — the actual code `runner_update_profile`
  raises is `invalid_plate_number`; the current key never matches, so it falls through to the
  (perfectly fine, just generic) humanised fallback "Invalid plate number.".
- Missing entirely: `invalid_language` (`runner_update_profile`), `village_not_found` (same),
  `phone_change_unsupported` (same — a rider should never actually hit this since Profile never
  sends a `phone` key, but worth a real sentence in case), `payload_required` /
  `nothing_to_update` (same, both edge cases), `invalid_file_path` (`runner_save_kyc_answer`),
  `invalid_preference_value` and `not_available` (`runner_update_preferences` — `not_available`
  is what a rider would see if `auto_accept: true` is ever wired up before the feature ships).
Why: none of this is broken — every one of these degrades to the humanised fallback ("Invalid
language.", "Not available.") which reads as acceptable English, just terser than the rest of the
file's copy. Flagging per the contract's own instructions rather than editing your file.
Blocking: no — shipping against the fallback, which is exactly what it is for.
Status: open
Answer:
