# Admin-control build — working rules

The fix builds' rules apply unchanged: `docs/fix-first-build/02-GUIDELINES.md`
and everything it points to (money rules, "a dry run proves arithmetic, not
access", extract-and-assert for large functions, the design docs for UI). The
owner principle is saved as the first rule: a business value is a setting with a
default equal to today, never a literal.

| Wave | Agent      | Worktree                               | Branch     | Ports     | Migrations             |
| ---- | ---------- | -------------------------------------- | ---------- | --------- | ---------------------- |
| A    | DB-1       | `C:\Users\DELL\errand_app-wt\ac-db1`   | `ac/db1`   | 3081      | `20260918000010`–`029` |
| A    | DB-2       | `C:\Users\DELL\errand_app-wt\ac-db2`   | `ac/db2`   | 3082      | `20260918000030`–`049` |
| B    | Admin-Apps | `C:\Users\DELL\errand_app-wt\ac-admin` | `ac/admin` | 3083      | none                   |
| B    | PWA-Apps   | `C:\Users\DELL\errand_app-wt\ac-pwa`   | `ac/pwa`   | 3084–3086 | none                   |

Two agents at a time on this machine: it has crashed twice this week and the
account's session limit has stopped three builds. **Commit at every green step.**

## Ownership in wave A

- **DB-1 only:** `settle__referral`, `customer_apply_referral_code`,
  `admin_referrals`, `order__cancel_split`, `order__cancel_refusal`,
  `admin_cancel_order`, `admin_cancel_preview`, `admin_resolve_dispute`, the
  `payments-checkout` and `billing-checkout` edge functions, and settings rows
  under `referral.*`, `cancellation.*`, `payments.*`.
- **DB-2 only:** everything else in its items: `customer_vendors`,
  `dispatch__plan_boost`, `find_dispatch_candidates`, `billing__feature_keys`,
  `admin_update_setting`, order placement, `admin_orders`,
  `vendor_orders_queue`, `runner_active_delivery`, the score functions,
  `address__service_radius_m`, `quote_order_pricing`, `market_day`, the
  `send-sms` and `dispatch-order` edge functions, and settings rows under every
  other prefix.
- A function both need: `05-REQUESTS.md` first.

When `db push` refuses because the other agent's migration is on the remote,
bring the file in byte-for-byte from the other branch; `--include-all` only for
your own out-of-order file; never `migration repair`. `pnpm db:types` after every
push.

## QA

Write-tests run through `scripts/qa/migration-dry-run.mjs`. Use
`QA_RIDER_INDEX` (DB-1 uses 5, DB-2 uses 6). Prove every refusal and every new
money path as the real actor through REST, twice. After your last migration:
both settlement checks, `loop-end-to-end.mjs`, `care-check.mjs`, the migration
guard, typecheck of every app you touched, `view-execute-privileges.sql`.

## Commits

End every commit message with:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UXbdcr5Uzio4KDdbox1cSp
```
