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
