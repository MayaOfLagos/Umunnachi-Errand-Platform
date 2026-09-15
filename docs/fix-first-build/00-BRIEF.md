# Fix-first build — brief

The Glovo lessons produced two plans (`docs/glovo-lessons/`). Both say the same
thing before anything else: stop the bleeding. This build closes the integrity
defects those plans verified against the live code and the live database on
2026-09-15. It adds no features. Every item is a repair, a guard, or a sentence
made true.

The detail for every item — the evidence with `path:line`, the surfaces, and the
guard rails — is in the plans. **Read the item's section there before you touch
it.** `01-CONTRACT.md` records only what this build adds on top: the owner, the
migration number, the names we are fixing, and the supervisor's corrections
where the plan was wrong or silent.

- Vendor plan, section "Fix first": `docs/glovo-lessons/02-vendor-onboarding-plan.md` (F1–F15)
- Four-sides plan, Tier 1 "Admin and ops": `docs/glovo-lessons/01-four-sides-plan.md` (Q17, Q19, Q20)

## Measured on the live database, 2026-09-15

These are the numbers that made the case; your proofs should move them.

| Fact                                                              | Value                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `platform_ledger` refund rows on orders that never delivered (F4) | 130 rows, −₦912,143.57                                                                                                                                                                                             |
| Refund rows on delivered orders (correct)                         | 1 row, −₦500                                                                                                                                                                                                       |
| Positive per-order ledger sources                                 | `vendor_commission`, `service_fee`, `runner_commission`                                                                                                                                                            |
| Stalls `open` without approved KYC (F1)                           | Ikenna Gas & Household (KYC `submitted`, 40 orders), Uche Suya Spot (`changes_requested`, 30 orders)                                                                                                               |
| Stalls on a plan or override that settlement ignores (F6)         | pro active: Chef Obinna's Grill, Mama Ngozi Kitchen; pro trialing: Oyeagu Provisions; starter active: Iya Basira Amala, Mama Chika's Store, Uche Suya Spot; exempt: Eke Market Fresh; custom 6%: Nkwo Farm Produce |
| `vendor-media` bucket (F12)                                       | public, allows gif + svg, 14 objects, **none** svg or gif                                                                                                                                                          |
| Minimum basket (F11)                                              | category floor `{"food":100000,"groceries":200000,"pharmacy":100000}`; every stall 100000 or 200000                                                                                                                |
| `support.phone` / `support.whatsapp`                              | both `+2348012345678`                                                                                                                                                                                              |

## Decisions the supervisor made (the plan said they must be made by hand)

1. **F1 backfill.** The two stalls above move from `open` to **`closed`**, not
   `pending_review`, because both have taken orders. Their owners reopen them
   the normal way after KYC is approved. Nkwo Farm Produce is already
   `pending_review` and stays. Every other open stall has approved KYC. The
   seed script must create those two stalls `closed` from now on.
2. **F6 back-pay: none.** Every subscription and every order on this project is
   demo seed data, and Paystack has only ever run in test mode, so no real stall
   has been overcharged. Settlement charges the resolved rate from the migration
   forward. This sentence goes into `docs/money-build/07-REQUESTS.md` with the
   seam.
3. **F6 over Q17.** The two plans disagree on how to resolve the vendor rate.
   The vendor plan is right: settlement runs as the runner, and
   `vendor_billing_resolve`'s auth predicate returns zero rows for a runner. Use
   an internal `vendor__fee_pct`, never the public resolver.
4. **Q18 is covered by F1 and F9**, except its `ops_visit` requirement row, which
   is **out**. A vendor-answered checkbox saying "ops visited" certifies nothing;
   recording the visit belongs to verification build B2 on the admin side.
5. **F11: every floor goes to zero**, including an `other` key. The delivery fee
   already makes a small order economic; the floor stays a lever ops can raise.

## What this build is not

Not the quick-win sweeps, not the cancellation money build (A-B1), not dispatch
(A-B2), not verification (B2), not the rider cash desk (R-B4). Where you find
one of those defects while working, write it in `04-FINDINGS.md` and move on.

## Who builds what

| Agent         | Items                         | Starts                                                              |
| ------------- | ----------------------------- | ------------------------------------------------------------------- |
| **Lifecycle** | F1, F2, F3, F9, F11, F12, Q19 | now                                                                 |
| **Money**     | F4, F5, F6, F7, F10, Q20      | now                                                                 |
| **Apps**      | F8, F13, F14, F15             | when the first of the two above merges; F8 after Money is on `main` |

## Definition of done

- Every item in `01-CONTRACT.md` shipped, or explicitly left with a reason.
- Every refusal proven as the real actor through the REST API with that actor's
  JWT, not only as the superuser (`supabase db query --linked` bypasses RLS,
  grants and `auth.uid()`).
- `npx supabase db query --linked -f scripts/qa/settlement-still-balances.sql`
  reports zero failures after your last migration.
- `node scripts/qa/loop-end-to-end.mjs` and `node scripts/qa/care-check.mjs`
  pass on your branch after your last migration.
- `node scripts/qa/prepush-migration-guard.mjs` passes.
- Typecheck clean in every app you touched. UI you changed screenshotted at
  360px and 1280px, in `docs/fix-first-build/reports/<agent>/`.
- A report at `docs/fix-first-build/reports/<agent>.md`: every file, every gate
  with its numbers, and anything undone with the reason.
