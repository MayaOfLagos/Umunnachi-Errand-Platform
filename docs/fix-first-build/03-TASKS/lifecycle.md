# Lifecycle — F1, F2, F3, F9, F11, F12, Q19

You own how a stall becomes visible and trusted: creation, approval, opening,
the KYC queue, the verified flag, the minimum basket, the media bucket, and one
settings cleanup.

## Order

1. **F1 + F2 in one migration** (`20260915000010`). They ship together: F1 hides
   new stalls and blocks opening without approval; F2 makes approval move a
   hidden stall to `closed` through the new `vendor__set_attendance`. The backfill
   uses that helper, so it lives in the same file.
2. **F9** — drop `admin_verify_vendor` and the admin toggle together.
3. **F3** — the queue view and its two filters.
4. **F11** — zero floors, settings, key-meta, seed, test.
5. **F12** — bucket and `MEDIA_ACCEPT` together.
6. **Q19** — grep first; the settings cleanup.

Batch the migrations however is safest, within `010`–`019`.

## Proofs you owe

- As an **admin JWT** through REST: `admin_set_vendor_status(<Nkwo Farm Produce>, 'open')`
  raises `kyc_not_approved`; `closed` and `suspended` still succeed on it (put it
  back to `pending_review` afterwards through the path that exists for it, and say
  which path you used).
- As an admin: `admin_create_vendor` creates a `pending_review` stall that a
  customer JWT cannot read. Remove the test stall afterwards.
- As an admin: `admin_review_kyc(…, 'approved')` on a `pending_review` stall
  leaves it `closed` with an attendance event whose source is `admin`; with
  `_keep_hidden => true` it stays `pending_review`. Use a stall you create for the
  purpose and remove it afterwards.
- As the **vendor owner**: after that approval, `vendor_set_open(true)` succeeds.
- The backfill moved exactly Ikenna Gas & Household and Uche Suya Spot, each with
  an attendance event.
- As a customer: a zero-floor grocery basket of one cheap item prices without
  `below_minimum_basket`.
- As a vendor: uploading an `image/svg+xml` object to `vendor-media` is refused.
- `scripts/qa/view-execute-privileges.sql` clean after F3.
- `scripts/qa/catalogue-reads.test.sql` passes with your change.
- Screenshots at 360 and 1280: the admin KYC tab with the new checkbox, the KYC
  queue with both filters, the admin vendors list without the verify toggle, and
  the vendor `ApprovedState` in its `closed` branch.

## Gates

Everything in `00-BRIEF.md` "Definition of done", plus
`pnpm --filter admin-web typecheck`, `pnpm --filter vendor-pwa typecheck`,
`pnpm --filter customer-pwa typecheck` if you touched it.
