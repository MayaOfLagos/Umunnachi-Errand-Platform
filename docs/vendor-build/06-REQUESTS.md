# Requests — vendor build

Append a block; the owner edits only `Status` and `Answer`. Statuses: `open` · `in progress` · `done (<migration|commit>)` · `declined (<why>)`.

```
### R-<n> · <from> → <to> · <short title>
Need:
Why:
Blocking: yes | no
Status: open
Answer:
```

---
### R-1 · Nkem → Amara · nicer copy for KYC raise codes in `raise-translation.ts`
Need: `RAISE_MESSAGES` (in `apps/vendor-pwa/src/lib/raise-translation.ts`, frozen for me) has no entries for the KYC codes `vendor_save_kyc_answer`/`vendor_submit_kyc` raise: `requirement_not_found`, `kyc_approved_locked`, `kyc_under_review`, `invalid_answer`, `kyc_incomplete`. Right now they fall through to the generic humaniser (e.g. "Kyc incomplete.", "Invalid answer.") which is serviceable but not great.
Why: consistent, friendlier error copy across the app, same pattern as the existing store/preferences codes.
Blocking: no — the fallback humanised text is acceptable and I'm shipping against it.
Status: done (supervisor, on main)
Answer: Added all five to `RAISE_MESSAGES` (Amara had finished her slice, so I made the change): `requirement_not_found`, `kyc_approved_locked`, `kyc_under_review`, `invalid_answer` (uses `details` when present), `kyc_incomplete` (lists what is missing from `details` when present). Merge main and they apply with no change on your side.

### R-2 · Femi → Amara/main · lapse banner slot in `app/(vendor)/layout.tsx`
Need: A shared banner slot in the shell (above `{children}` in `app/(vendor)/layout.tsx`, frozen for me) so a lapsed-subscription notice shows on every page, not just the three I own.
Why: The task brief asks for the lapse banner "on every page"; `lapsed` only locks branding/analytics/priority_dispatch/featured_listing (never orders/menu/wallet/payouts), so it's informational everywhere, not just where I gate features.
Blocking: no — I built `src/components/money/lapse-banner.tsx` (server-safe, reads `Entitlements`) and render it at the top of `/wallet`, `/payouts` and `/billing`, which covers my slice end to end.
Status: done (supervisor, on main)
Answer: Lifted your component into the kit as `components/ahia/lapse-banner.tsx` and rendered it once in `app/(vendor)/layout.tsx`, so a lapsed vendor sees it on every page rather than only the money ones; removed the three per-page copies. It still reads `entitlements` the layout already has, so no extra query.

### R-3 · Femi → Amara/main · payout raise codes in `raise-translation.ts`
Need: `RAISE_MESSAGES` has no entries for `vendor_request_payout`/`vendor_cancel_payout`/`vendor_remove_bank_account` codes: `amount_below_minimum` (detail = minimum kobo), `bank_account_not_found`, `bank_account_unverified`, `payout_in_progress` (detail = open count), `insufficient_funds` (detail = balance kobo), `payout_not_found`, `bank_account_in_use` (detail = a sentence already). They currently fall through to the generic humaniser ("Amount below minimum.", "Insufficient funds.") — serviceable but doesn't surface the actual minimum/balance from `details`.
Why: same reasoning as R-1 — friendlier, specific copy ("Enter at least ₦1,000.", "You only have ₦3,200 available.").
Blocking: no — I validate amount/account/open-payout client-side against `vendor_wallet_summary` before calling the RPC, so the raw fallback text is rarely hit, and I'm shipping against it.
Status: done (supervisor, on main)
Answer: Added payout and subscription copy to `RAISE_MESSAGES` (payout_too_small, insufficient_funds, payout_already_open, payout_not_cancellable, bank_account_not_found/unverified/in_use, last_bank_account, plan_not_found/inactive, already_on_plan, no_active_subscription, subscription_managed_by_admin). Also made `lib/edge.ts` prefer a function\'s human `message` over its machine `error` code, which is what your local `edgeErrorMessage()` was working around — you can drop that helper next time you touch those files.
