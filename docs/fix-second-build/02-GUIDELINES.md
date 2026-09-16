# Fix-second build — working rules

The first build's rules apply unchanged: `docs/fix-first-build/02-GUIDELINES.md`
(two agents pushing migrations to one database, extract-and-assert for large
functions, session limit, commits) and everything it points to. Only the table
changes.

| Agent   | Worktree                                   | Branch         | Ports                                  | Migrations             |
| ------- | ------------------------------------------ | -------------- | -------------------------------------- | ---------------------- |
| Refunds | `C:\Users\DELL\errand_app-wt\fix2-refunds` | `fix2/refunds` | 3061 customer, 3062 admin              | `20260916000010`–`019` |
| Riders  | `C:\Users\DELL\errand_app-wt\fix2-riders`  | `fix2/riders`  | 3063 runner, 3064 customer             | `20260916000020`–`029` |
| Apps    | `C:\Users\DELL\errand_app-wt\fix2-apps`    | `fix2/apps`    | 3065 admin, 3066 vendor, 3067 customer | none                   |

When `db push` refuses because the other DB agent's migration is on the remote,
bring the file in byte-for-byte from `fix2/<other>`. If the refusal is only
ordering, `db push --include-all` applies your out-of-order local file; never
`migration repair`.

## Ownership

- **Refunds** only: `admin__refund_to_wallet`, `admin_issue_refund`,
  `customer_cancel_order`, `admin_cancel_order`, `vendor_respond_to_order`,
  `orders_auto_decline_stale`, `vendor_reject_order`, `order_settlement_check`,
  `settle__components`, the new `order__fail_no_runner`, `place_order` and the
  custom-errand creation path, `supabase/functions/dispatch-order`,
  `scripts/qa/care-check.mjs` step 4.
- **Riders** only: `runner_request_payout`, `settle__resolve_runner_fee`,
  `runner_confirm_delivery` (only if P2 needs the extract-and-assert edit),
  `quote_errand_pricing`, the runner app, the customer errand form copy, the QA
  scripts' rider index and the `*.test.sql` harness guard. For P6, touch only the
  rider-index lines of `care-check.mjs`; step 4 is Refunds'.
- **Apps** only: admin-web, vendor-pwa, the customer app outside the errand form,
  `scripts/seed-demo.mjs`, storage uploads for the seed repair.

Three agents run at once on a 16 GB machine: one dev server and one Playwright
browser each at most, stopped as soon as a screenshot is taken.

## QA collisions

Until P6 lands, the QA scripts share one rider. If `loop-end-to-end.mjs` or
`care-check.mjs` stops with `already_on_delivery`, another agent's run has that
rider; wait a few minutes and run again. Do not change the credentials file.

## Commits

End every commit message with:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UXbdcr5Uzio4KDdbox1cSp
```
