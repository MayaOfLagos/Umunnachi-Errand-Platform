# Ekene — payment

**Slice:** customer payment. Seam 3, the wallet, the top-up that did not exist,
Paystack, cash behind its setting, and the webhook-driven transition that makes
an order real to a vendor.

**Migrations:** `20260912000004_order_payment.sql` (merged),
`20260912000009_payment_replay_is_silent.sql`,
`20260912000010_resume_order_payment.sql` — **all three applied to the shared
database.** `000009` is on `main`; `000010` is on `checkout/ekene` and is the
one commit Adanna is waiting for.

**Edge functions:** `payments-checkout` and `payments-verify` are new;
`paystack-webhook` is extended. All deployed, and so are `bank-resolve`,
`billing-checkout`, `billing-verify` and `dispatch-order`, because `_shared/auth.ts`
gained one export and a shared module is baked into every bundle at deploy time.

---

## The invariant, in one line

**An order never reaches a vendor before its money is real, and Paystack telling
us twice does not charge anybody twice.**

---

## What was there before

`order__take_payment` was Ifeoma's stub returning `{"state":"pending"}`, so every
order sat at `created` forever and no vendor ever saw one. There was no way for a
customer to put money into their own wallet at all — only `admin_adjust_wallet`
and the refund path could write a customer balance — so "Pay with Errand wallet"
worked for somebody who already had one and for nobody else. The checkout page
showed a hardcoded ₦8,200 and the Place order button opened a drawer.

---

## Evidence

Everything below is against the real shared database. Assertion runs are inside
the dry-run harness (one transaction, ending in `rollback`); the lines marked
**live** are committed rows you can go and read.

### A wallet order settling instantly — live

```
customer_price_cart → subtotal 650,000 · delivery 120,296 · service 16,250 · tip 20,000 · total 806,546
place_order         → E14486 · status vendor_pending · payment.state settled
                      reference wal_1ecf7fd2ce8944828e60be55fcf82dc9
same key again      → same order_id, replayed: true, nothing written

wallet tx   spend − 806,546 → balance_after 2,986,954
            key `order-payment:1ecf7fd2-…:ekene-live-1789184134170`
intent      internal · settled · order_payment · 806,546
audit       order.placed, order.payment_settled
price check balanced: true
```

**And then something better than I could have arranged.** E14486 was
auto-declined by the vendor accept timeout while I was taking screenshots. The
existing refund path — machinery nobody in this build touched — found the settled
intent, credited the full 806,546 kobo back and marked the intent `refunded`:

```
tx      spend − 806,546 → 2,986,954
        refund + 806,546 → 3,793,500   "Vendor did not accept in time"
intent  internal · refunded
events  created → vendor_declined → cancelled_by_vendor → refunded
```

That works **because a wallet payment writes a `payment_intents` row.**
`admin_cancel_order` decides whether an order was paid for by looking for one
(`20260907000002:159`). Without it the refund path would have read a paid order
as unpaid and returned nothing.

### A card order sitting at `created` until the webhook — live

```
payments-checkout → E14493 · status created · payment.state redirect
                    reference ord_48704d11fe684c51bea2cc1589402640
                    authorization_url https://checkout.paystack.com/r5x4l3ew7k7gblx
order    E14493 · created · card · 1,450,296
intent   paystack · processing · order_payment · with the checkout url
wallet   []                     ← no money has moved
audit    order.placed, order.payment_initiated
```

Then the webhook, against that exact order, inside a rolled-back transaction so
no fake capture is committed:

```
before              order=created  intent=processing  in_vendor_queue=false
                    audit=[order.placed, order.payment_initiated]
                    wallet_tx=1333  notifications=319
delivery 1          applied:true  order_moved:true  → vendor_pending, intent captured
delivery 2 (retry)  applied:false already_captured:true  order_moved:false
delivery 3 (verify) applied:false already_captured:true  order_moved:false
after               order=vendor_pending  intent=captured
                    audit=[order.placed, order.payment_initiated, order.payment_settled]
                    order_events=[created, note_added/payment_captured]
                    wallet_tx=1333  notifications=321
                    order_settlement_check passes on every delivered order
```

One capture, one audit row, one vendor notification, three deliveries.

### The same webhook delivered twice, changing nothing — **live, committed**

The one that matters most, on the real database as the service role:

```
before any delivery        intent=processing order=created payment_failed_audit=8 payment_events=2 wallet_tx=0
delivery 1                 {"status":"failed","applied":false}
after delivery 1           intent=failed     order=created payment_failed_audit=9 payment_events=4 wallet_tx=0
delivery 2 — Paystack retried    {"already_failed":true,"applied":false,"order_moved":false}
delivery 3 — customer reloaded   {"already_failed":true,"applied":false,"order_moved":false}
after deliveries 2 and 3   intent=failed     order=created payment_failed_audit=9 payment_events=4 wallet_tx=0

→ the second and third deliveries changed NOTHING
```

Before `20260912000009` those two deliveries would have taken the audit count to
11 and the payment events to 8.

The capture side of the same property, proved the same way earlier through the
deployed `payments-verify`: two further verifies of an abandoned reference,
`already_failed: true` both times, audit and payment-event counts identical
either side.

### A short-balance refusal that names the shortfall

```
place_order(wallet, 40 × the most expensive dish)
  → insufficient_wallet_balance
    DETAIL: balance 2986954 kobo, order needs … kobo, short by … kobo
    HINT:   Top up the wallet by at least the shortfall, or pay by card instead.
no order row, no intent row — the whole transaction rolled back
```

The UI turns that DETAIL into "Your wallet is ₦1,585.68 short. Add money, or pay
by card instead", and offers exactly the shortfall as a pre-filled top-up.

### Access, under real roles

Every behavioural assertion runs under `set local role authenticated` with a real
uid in `request.jwt.claims`, and the webhook ones under
`set local role service_role`. Not from the superuser connection — a dry run
proves arithmetic, not access.

```
a customer cannot credit their own wallet          permission denied for function pay__wallet_move
a customer cannot settle their own order           permission denied for function payments_apply_paystack
somebody else's order id, resuming payment         order_not_found  (never `forbidden`: not an oracle)
anon → payments-checkout                           401 unauthenticated
paystack-webhook with a bad signature              401 bad_signature
every pay__ internal, anon + authenticated         revoked
customer_start_topup / customer_payment_config     authenticated only
scripts/qa/view-execute-privileges.sql             0 rows
order_settlement_check on every delivered order    passes
```

### Assertion runs

| File | Result |
| --- | --- |
| `scripts/qa/order-payment.test.sql` | **43/43** |
| `scripts/qa/resume-payment.test.sql` | **7/7** |
| `scripts/qa/view-execute-privileges.sql` | 0 rows |

---

## Screenshots

`docs/checkout-build/reports/shots/`, 360 first, then 320 and 430, taken through
`scripts/qa/payment-widths.mjs` with a real demo customer session and a cart
seeded from live vendor and menu-item uuids. **Looking at them found two bugs
typecheck could not:**

* `checkout-shortfall-320.png` showed the wallet rendered disabled and still
  *selected*, so the Pay button looked ready over a method the server was about
  to refuse. The picker chose once, before the cart had a price — when a wallet
  covers a total that does not exist yet. It now re-picks whenever the usable set
  changes.
* `payment-return-unpaid-360.png` reported a perfectly good verification as "we
  could not reach the payment service". `revalidatePath` throws when called
  during a Server Component render; the catch turned that into a network
  failure and the sentence was the only symptom.

| Shot | What it shows |
| --- | --- |
| `wallet-*.png` | real balance, real ledger, `data/wallet.ts` deleted |
| `wallet-topup-*.png` | the top-up drawer that did not exist |
| `checkout-payment-*.png` | wallet + card + transfer, **no cash**, summary priced by `customer_price_cart` |
| `checkout-shortfall-*.png` | "₦29,870 — ₦166,633 short", card auto-selected, "Add ₦166,633 to your wallet" |
| `payment-return-*.png` | no reference |
| `payment-return-unpaid-*.png` | the real abandoned E14493, reported truthfully |
| `home-wallet-card-1280.png` | Chinaza's rail card, back against the real balance |

No console or page errors at any width.

---

## Definition of done

- [x] Migration applies with `db push`, announced on `04-BOARD.md` before and after — three times
- [x] `pnpm db:types` regenerated (and picked up 1,094 lines `main` was missing — see findings)
- [x] `pnpm typecheck` passes across all 9 packages
- [x] `pnpm lint` clean for customer-pwa and admin-web
- [x] Every new RPC `security definer`, `search_path` pinned, caller from the JWT, audit row written
- [x] No new table, so no new RLS — `payment_intents`, `wallets`, `wallet_transactions` policies untouched
- [x] `scripts/qa/view-execute-privileges.sql` returns zero rows
- [x] Access proven under `set local role authenticated` and `set local role service_role`
- [x] `order_settlement_check` still passes on every delivered order
- [x] Fixtures replaced are deleted — `apps/customer-pwa/src/data/wallet.ts` is gone
- [x] Screenshots at 360, 320, 430, in `reports/shots/`, and looked at
- [x] `06-FINDINGS.md` — nine entries

### Checklist from `03-TASKS/ekene.md`

- [x] `order__take_payment` returning the exact contract shape
- [x] Wallet debit, refusing with the shortfall named in kobo
- [x] Customer top-up through Paystack, audited as `wallet.funded`
- [x] `payment_intents` rows with `purpose = 'order_payment'`
- [x] Webhook-driven `created` → `vendor_pending`, idempotent under replay
- [x] Cash gated on `runner.cash_enabled`, absent when false, not hardcoded, not deleted
- [x] Settings + `key-meta.ts` entries for `payments.*`, on a new Payments tab
- [x] `order.payment_initiated`, `order.payment_settled`, `order.payment_failed`
- [x] Access proven under real roles, not from a superuser connection

---

## What I got wrong

**I shipped `20260912000004` believing the replay guard was complete.** It
covered `captured` and `settled` and nothing else, so a replayed *failure*
re-marked the intent and wrote another `order.payment_failed` every time.
Verifying one abandoned reference six times while screenshotting produced six
identical audit rows and eighteen payment events for E14493. No customer was ever
at risk of a second charge — the capture guard held — but six identical failure
rows look like six failed attempts, and that is exactly the signal a support
question turns on when a customer disputes a charge. Fixed in `000009`, proved
live above. The lesson: *idempotent* was tested on the happy path and assumed on
the sad one.

**I named the fix `20260912000008`, which was already applied under Ifeoma's
name.** `db push` keys its history on the version, not the filename, so it would
have skipped my file without reading it and printed "Finished supabase db push."
The coordinator caught it. `prepush-migration-guard.mjs` reports "safe to push"
in that state, because by its reckoning it is — written up in `06-FINDINGS.md`
with the two checks that would close it.

**I pushed `20260912000010` and left the file untracked**, so a live schema
change existed in exactly one directory and nowhere in version control. Worse
than applied-but-unmerged, because there was nothing to merge. Committed as
`66e9eee`.

---

## Not done, and why

* **No customer payout.** `/wallet`'s Withdraw drawer was a fake form; I replaced
  it with an honest empty state pointing at support rather than deleting an
  approved part of the layout. There is no payout RPC for a customer and it is
  nobody's slice in this build. `06-FINDINGS.md`.
* **No `payments.max_topup_kobo`.** The contract gives a minimum and no maximum
  and I added no key that is not in the contract. Recorded so the asymmetry is
  deliberate.
* **The seed extension needs a `--reset`,** which is the supervisor's to run
  while Adanna and Somto are working against the database.
* **One deliberate live write:** `admin_adjust_wallet` for ₦25,000 to Chidi Agu,
  noted "QA float for the payment slice (Ekene)", so the settled path could be
  exercised before a reset. Audited like any other adjustment; reverse it freely.

---

## For whoever reads this next

* **`order.payment_failed` cannot be written from `place_order`'s transaction.**
  Ifeoma was right. Seam 3 therefore never returns `failed`: everything that can
  go wrong there is a refusal before any money moves, raised with a name the
  customer can act on. Real failures are recorded from `payments_apply_paystack`,
  against an intent that already exists.
* **`on conflict do nothing` is forbidden on `wallet_transactions`.**
  `apply_wallet_transaction` is a BEFORE trigger: it moves the balance and only
  then does the row meet the unique index, so `do nothing` keeps the movement and
  discards the row. Every wallet write here pre-checks its key under the wallet's
  own row lock.
* **The database cannot call Paystack** — `pg_net` is async and the `http`
  extension would put the secret key in the database. The database mints the
  intent and reference; `payments-checkout` makes the one HTTP call.
* **Errand never sees a card number.** The card is typed on Paystack's hosted
  page, and there is deliberately nowhere in the customer app to enter one.
* **Edge functions do not ship with `db push`.** If you touch `_shared/`, every
  function that imports it is a commit behind until you redeploy it.
