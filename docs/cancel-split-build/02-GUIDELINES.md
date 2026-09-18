# Cancel-split build — working rules

The fix builds' rules apply unchanged: `docs/fix-first-build/02-GUIDELINES.md`
and everything it points to (`docs/money-build/03-GUIDELINES.md` for money,
`docs/care-build/02-GUIDELINES.md`, the customer, vendor and runner design
docs for UI). Read `docs/fix-second-build/reports/refunds.md` before touching a
cancel path: it rewrote all of them yesterday.

| Agent      | Worktree                                 | Branch       | Ports                                               | Migrations             |
| ---------- | ---------------------------------------- | ------------ | --------------------------------------------------- | ---------------------- |
| Split-DB   | `C:\Users\DELL\errand_app-wt\split-db`   | `split/db`   | 3071 customer                                       | `20260917000010`–`019` |
| Split-Apps | `C:\Users\DELL\errand_app-wt\split-apps` | `split/apps` | 3072 customer, 3073 vendor, 3074 runner, 3075 admin | none                   |

## Ownership

- **Split-DB** only: `customer_cancel_order`, `admin_cancel_order`, the new
  `order__cancel_split` and `customer_cancel_preview`, `order_settlement_check`'s
  cancelled path (fill it, do not rewrite it), notifications for these paths,
  `scripts/qa/care-check.mjs` cancel expectations, new QA test files.
- **Split-Apps** only: the customer cancel drawer and `order-care.ts`, the
  vendor cancellation card and vendor support topic, the runner cancelled page
  and runner support topic, admin `key-meta.ts` and the admin order money view.
- Neither agent edits `vendor_reject_order`, `vendor_respond_to_order`,
  `orders_auto_decline_stale` or `order__fail_no_runner`: their rule (the
  customer gets everything back) does not change.

## Two rules this build must not break

- Every share comes out of the customer's payment through Errand, measured the
  way the fix-second build defined it. Errand never pays a stall or rider from its
  own pocket on a cancel.
- `order_settlement_check` balances every cancelled order, old and new, after
  every migration. Old cancellations stay as fix-second recorded them.

## QA

- Write-tests run through `scripts/qa/migration-dry-run.mjs`; they refuse to run
  directly (`qa.dry_run` guard).
- Use `QA_RIDER_INDEX` so your QA runs do not collide with the other agent's; the
  riders that can ride are listed in `scripts/qa/loop-end-to-end.mjs`'s header.
- One dev server and one Playwright browser each, stopped as soon as the
  screenshots are taken.

## Commits

End every commit message with:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UXbdcr5Uzio4KDdbox1cSp
```
