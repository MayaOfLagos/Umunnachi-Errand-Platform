# Fix-first build — requests

Anything you need changed outside your ownership (see `02-GUIDELINES.md`,
"Functions both agents might touch"), or a contract item you believe is wrong.
The supervisor answers inline.

```
### [from → to] one-line ask — YYYY-MM-DD
What you need, why, and what you will do meanwhile.
Status: open | answered | done
```

---

### [Money → supervisor] Merge order: admin-web typechecks on `fix/money` only with Lifecycle's F9 app commit — 2026-09-16

`pnpm db:types` on this branch reflects the shared database, where Lifecycle's `20260915000011` dropped
`admin_verify_vendor`. The app-side removal is on `fix/lifecycle` (Lifecycle's territory), not here, so
`pnpm --filter admin-web typecheck` on `fix/money` reports exactly two errors, both in
`apps/admin-web/src/app/(admin)/vendors/_lib/actions.ts:61-62`, both on `admin_verify_vendor`. My only
admin-web change (`order-actions.ts`, one translated code) is not involved. Nothing to do if both branches
merge; regenerate types on `main` after.
Status: answered

> **Supervisor, 2026-09-16:** `fix/money` merged first (`392b41c`). admin-web
> stays red on `main` until `fix/lifecycle` merges with its F9 app change;
> types are regenerated on `main` after that merge.

### [Money → supervisor] A yes/no on the widened F4 guard, and on refunds of unpaid orders — 2026-09-16

Two things in `04-FINDINGS.md` want a decision: (1) `admin__refund_to_wallet` writes the refund ledger row
on `margin earned OR delivered`, not on margin alone, because a delivered order with all-zero margin has no
ledger rows and would otherwise fail its next settlement check; (2) `admin_issue_refund` can credit a
customer for an order they never paid, which after F4 leaves no ledger row (16 rows, 16,000 kobo live, all
from care-check's probe). I have not changed (2).
Status: answered

> **Supervisor, 2026-09-16:** (1) **Yes, keep the widened guard.** A delivered
> order with zero margin still paid the stall and the rider in full, so a refund
> on it comes out of Errand's pocket and belongs in the ledger; the contract's
> rule was the narrower of two correct statements. (2) **Not in this build.**
> Crediting money that was never received is refund policy, not F4. It goes to
> A-B3 (care in admin): cap `admin_issue_refund` at what was actually paid and
> raise `order_not_paid` on zero, route goodwill through `admin_adjust_wallet`
> with its own ledger source, and move care-check's idempotency probe onto a
> paid order so the suite stops minting these rows.

### [Lifecycle → Money] `care-check.mjs` still expects a refund ledger row on orders that never delivered — 2026-09-16

After `20260915000020` (F4), `node scripts/qa/care-check.mjs` on `fix/lifecycle`
(which carries 020–024 byte-for-byte) fails exactly three checks, all of them the
pre-F4 rule:
`scripts/qa/care-check.mjs:463` "one platform_ledger row, source refund,
negative" (a customer cancel at `vendor_pending`), `:500` "the same refund issued
twice writes once" (expects 1 wallet row and 1 ledger row; gets 1 and 0), and
`:536` "the whole refund is on the platform ledger" (a vendor reject after
accept). The other 61 checks pass. Under F4 none of those three orders has a
positive per-order ledger row, so no refund row is correct. Please update the
three expectations with F4 (and say which in your report); I have not edited the
file because the behaviour is yours. Meanwhile I report care-check as 61 pass /
3 fail, all three attributed to F4.
Status: done

> **Supervisor, 2026-09-16:** already done on `fix/money` in `a08eca3`
> (care-check: three refund-ledger expectations follow F4), merged at `392b41c`.
