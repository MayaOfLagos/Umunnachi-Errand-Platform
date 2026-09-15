# Fix-first build — contract

Each item: owner, migration, the names it creates or changes, and the
supervisor's notes. The evidence and guard rails are in the plan section named
in brackets; this file does not repeat them. Where a note below contradicts the
plan, the note wins.

Migration numbers: **Lifecycle `20260915000010`–`019`, Money `20260915000020`–`029`.**
Apps writes no migration. If you need one, ask in `05-REQUESTS.md`.

New named errors this build introduces (add each to the translating app's
`raise-translation.ts` in the same commit that first raises it):

| Error                   | Raised by                 | Meaning                                                                        |
| ----------------------- | ------------------------- | ------------------------------------------------------------------------------ |
| `kyc_not_approved`      | `admin_set_vendor_status` | Asked to open a stall whose KYC is not approved and which is not grandfathered |
| `dispute_never_settled` | `admin_resolve_dispute`   | Asked to resolve as `delivered` an order that never went through settlement    |

---

## Lifecycle

### F1 — creation defaults to hidden; opening needs approval [vendor plan F1]

- `admin_create_vendor`: default `pending_review`.
- `admin_set_vendor_status`: `_status = 'open'` raises `kyc_not_approved`
  unless `vendor_kyc.status = 'approved'` or `vendors.is_verified`. `closed` and
  `suspended` stay unconditional.
- **Correction:** the plan asks for an `admin__audit` row "for the refusal". A
  row written before a `raise` rolls back with it. Do not write one; the refusal
  is the raise. Say so in the function comment.
- Backfill per brief decision 1, inside a do-block that raises a notice naming
  every stall it moves, and writes the attendance event through
  `vendor__set_attendance` (F2) with source `admin` and a note naming this
  build. If the query finds any stall other than the two named in the brief,
  **raise and stop** rather than move it.
- `scripts/seed-demo.mjs`: those two stalls are created `closed`.

### F2 — approval moves a hidden stall to closed, and the app tells the truth [vendor plan F2]

- New internal `vendor__set_attendance(_vendor_id uuid, _open boolean, _source text, _note text)`,
  extracted from `vendor_set_open`: the status write, the
  `vendor_attendance_events` row and the audit row. `vendor_set_open` calls it.
  Update the single-writer comment at `20260908000001:107`. Revoke from
  `public, anon, authenticated`; grant to `service_role`.
- `admin_review_kyc(_vendor_id uuid, _decision text, _note text, _keep_hidden boolean default false)`.
  **Drop the three-argument signature explicitly** (a new parameter makes an
  overload) and re-grant. On `approved`, when the stall is `pending_review` and
  `_keep_hidden` is false, call `vendor__set_attendance(_vendor_id, false, 'admin', …)`
  so the stall becomes `closed`. Never touch `suspended`, `open` or `closed`.
- The approval notification body says the stall is approved and can be opened
  from the app. It no longer says everything is unlocked if the stall is still
  hidden.
- Admin: `vendor-kyc-tab.tsx` gets "Approve without making the stall visible",
  default off, passed through `reviewVendorKyc`.
- Vendor PWA: `ApprovedState` branches on the stall's real status
  (`closed` → open your stall; `pending_review` → Errand will make it visible;
  `suspended` → the reason and support; `open` → you are live). Make
  `vendor_pending_review` in `raise-translation.ts` true.
- Amend `docs/vendor-build/02-CONTRACT.md:41` in the same commit.

### F3 — the KYC queue shows whether the stall is live [vendor plan F3]

- `admin_runner_kyc_queue` carries `vendor_status` (`null::public.vendor_status`
  in the runner branch). Run `scripts/qa/view-execute-privileges.sql` before the push.
- `kyc-queue-table.tsx`: filters "Approved but not live" and "Live but not verified".

### F9 — one writer of `is_verified` [vendor plan F9]

- Drop `admin_verify_vendor`. Remove the Verify/Unverify toggle from
  `use-vendor-toggles.ts`, `vendors-table.tsx` and `vendor-header-actions.tsx`
  in the same commit as the migration, or admin stops typechecking after
  `pnpm db:types`.
- The detail page's KYC tab and `admin_set_vendor_status('suspended', reason)`
  are the two ways trust is granted or withdrawn.

### F11 — no minimum-basket wall by default [vendor plan F11]

- Table default 0; every row 0; `admin_create_vendor` coalesces to 0.
- `pricing.min_order_kobo` → `{"food":0,"groceries":0,"pharmacy":0,"other":0}`.
- `apps/admin-web/src/components/settings/key-meta.ts`: widen the entries to
  include `other`.
- `scripts/seed-demo.mjs` (the grocery stalls at 200000) and
  `scripts/qa/catalogue-reads.test.sql:125` updated. Check the customer vendor
  page and cart at a zero floor render no "minimum" line.

### F12 — the public media bucket accepts images only [vendor plan F12]

- Bucket `vendor-media` allowed types: jpeg, png, webp. `MEDIA_ACCEPT` in
  `apps/vendor-pwa/src/components/catalog/media.ts` narrowed **in the same
  commit**. Re-count objects first; 0 svg/gif was measured on 2026-09-15.

### Q19 — one night window [four-sides plan Q19]

- One definition of night: the keys the pricing engine actually reads. Fix the
  description on `hours.platform_close` that still claims to start the night
  surge; label `hours.platform_open/close` as displayed, not enforced.
- `features.rain_multiplier_active`: **grep every app, function and view first.**
  If nothing reads it, remove it from `admin_settings`, the `feature_flags`
  mirror and `key-meta.ts` together, with an `audit_log` row. If anything reads
  it, leave it and write a finding.

---

## Money

### F4 — a refund only costs Errand margin on an order that is delivered [vendor plan F4]

- `admin__refund_to_wallet`: write the negative `refund` ledger row only when
  the order has a positive per-order ledger row (`vendor_commission`,
  `service_fee`, `runner_commission`). Explicit `if`, with a comment naming the
  three sources.
- **Correction — the plan misses a path.** A refund made before delivery on an
  order that is later delivered really does come out of margin: the stall and
  rider are then paid in full. Under the new rule that refund would have no
  ledger row, `settle__components` would count its wallet row, and
  `runner_confirm_delivery` would raise `settlement_imbalance` and block the
  delivery. **Find every path that can refund an order that still goes on to
  `delivered`.** If one exists, add
  `settle__deferred_refunds(_order_id uuid)` — writes the missing refund ledger
  row for each completed refund wallet row on the order, keyed by the idempotency
  key the seam would have used, a no-op on re-run — and insert one `perform` of it
  into `runner_confirm_delivery` immediately before `order_settlement_check`,
  using the extract-and-assert pattern. Prove it with a rolled-back
  refund-then-deliver on a real order. If no such path exists, prove that in
  your report with the status guard of each refund function.
- Backfill by deletion, with a do-block reporting count and kobo (expect 130
  and −91,214,357). Comment that `20260915000001`'s backfill must never be re-run.
- End with the rolled-back sanity loop over every delivered order carrying a refund.

### F5 — every refund path is idempotent where it must be and checked [vendor plan F5]

- As the plan says, with this addition for `admin_resolve_dispute`:
  **`outcome = 'delivered'` on an order that never settled raises
  `dispute_never_settled`** before any write, with a hint to resolve as
  cancelled. Today that branch sets `status = 'delivered'` with no settlement,
  and adding the check at the end would turn that into an unexplained
  `settlement_imbalance`. Detect "never settled" by the absence of the order's
  delivery settlement rows, not by `delivered_at`. Write the change up in
  `04-FINDINGS.md` as closing four-sides live defect 7.
- `orders_auto_decline_stale`: per-order sub-block, exactly as the plan says.

### F6 — settlement charges the rate the stall's billing page shows [vendor plan F6]

- New `vendor__fee_pct(_vendor_id uuid) returns table (fee_pct numeric, fee_source text)`,
  `security definer`, no auth predicate, revoked from `public, anon, authenticated`,
  execute to `service_role`. It is the CASE from `vendor_billing_resolve`,
  unchanged; `vendor_billing_resolve` then reads it, so the two can never drift.
- A `settle__vendor_commission` seam in the shape of `settle__runner_commission`,
  read by `runner_confirm_delivery` through an extract-and-assert edit anchored on
  `coalesce(v_vendor.commission_pct,`. Clamp the rate to [0, 100] and the
  commission to [0, subtotal]. A null rate falls back to the existing ladder, never
  to zero.
- Record `fee_pct` and `fee_source` in the `delivered` event payload and the vendor
  wallet note.
- Test: settle a delivery **as the runner** for a stall on `pro` and assert 5%;
  for Eke Market Fresh (exempt) assert 0 commission and a balanced check.
- `loop-end-to-end.mjs` and `care-check.mjs` may assume 10% for Chef Obinna's
  Grill (on `pro`). Update any expectation that does, and say which.
- Copy: `apps/vendor-pwa/src/app/(vendor)/billing/_lib/copy.ts:34`,
  `apps/vendor-pwa/src/app/(vendor)/support/_lib/topics.ts:29`, and any third
  string that claims a rate settlement did not honour. Same commit.
- Log the seam and brief decision 2 in `docs/money-build/07-REQUESTS.md`.

### F7 — accepting a new order needs the `orders` entitlement [vendor plan F7]

- Gate the accept branch of `vendor_respond_to_order` only. Align
  `apps/vendor-pwa/src/app/(vendor)/orders/_lib/actions.ts` and amend
  `docs/vendor-build/02-CONTRACT.md:53`.

### F10 — an auto-decline never blames the stall for our default [vendor plan F10]

- As the plan says. Audit `order.auto_declined_unverified`. Customer copy names
  the stall and says it is not taking orders yet, nothing more.

### Q20 — the referral cap is enforced [four-sides plan Q20]

- Inside `settle__referral`. Never raises. Return
  `{"applies": false, "why": "over_cap"}` and mark the referral `ineligible` with a
  reason. Count credited `referral_credit` wallet rows by `related_referral_id`.
  The cap only; **no velocity check** in this build.

---

## Apps

### F8 — no permissive entitlements in production [vendor plan F8]

- After F7 is on `main`. As the plan says, including the `orders = true`
  carve-out and the one retry.

### F13 — the vendor's signed URL is for its own files only [vendor plan F13]

### F14 — the vendor sees the document she just uploaded [vendor plan F14]

- Inline image preview from a client-fetched signed URL; the synchronous-tab
  pattern for PDF. Add `invalid_file_path` to the vendor `raise-translation.ts`.

### F15 — no placeholder support numbers [vendor plan F15]

- Every listed file in the vendor and runner apps reads the support settings;
  a missing channel hides its button; no literal fallback; the `mailto:` is
  replaced by the WhatsApp and phone links.
- **Note for the report, not a fix:** the live `support.phone` and
  `support.whatsapp` are both `+2348012345678`, which looks like a placeholder.
  Changing a setting is ops' call; say it in the report so the supervisor can
  raise it with the owner.
