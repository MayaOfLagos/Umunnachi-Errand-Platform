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
