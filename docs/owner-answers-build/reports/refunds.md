# Refunds — report

Branch `oa/refunds`, worktree `errand_app-wt/oa-refunds`. Items R1–R6, owner
decisions D1 (F5), D2 (F7) and D4 (F9). Eight migrations, `20260919000020`
through `20260919000027`, all applied to the shared project.

**The line held.** No refund amount changed. Both settlement gates are green
with the same numbers as `main`, kept money included:
`settlement-still-balances` 405 checked / 0 failed, and
`settlement-cancelled-balances` 253 / 0 with `kept_kobo` 41,415,039 across 79
rows — identical to the baseline I took before the first push.

---

## What I built

### R1 — a refund is Errand credit (`…020`, `…021`, `…026`, `…027`)

`refunds.destination` (`wallet`, private) and `refunds.deduction_kobo`
(`0`, private). The deduction is taken in **one place**:
`admin__refund_to_wallet`, which is the funnel every refund path already ran
through — `order__fail_no_runner`, `customer_cancel_order`,
`admin_cancel_order`, `admin_resolve_dispute` and `admin_issue_refund` all call
it, and `order__cancel_split` only calculates. One place is the whole design:
there is exactly one line that can get the arithmetic wrong.

The wallet row carries the **net** credit. The ledger carries two rows whose sum
is what the single row carried before:

| row                      | amount     | when                                                     |
| ------------------------ | ---------- | -------------------------------------------------------- |
| `refund`                 | −**gross** | only when there was margin to give back (unchanged rule) |
| `refund_deduction` (new) | +kept      | whenever a deduction was taken                           |

So `settle__components` sees `refunded_kobo` fall by exactly as much as
`platform_take_kobo` rises, and a delivered order's drift stays zero. For a
cancelled order that never settled, `order__record_retained` now **subtracts**
the deduction rows before writing `cancellation_retained` — otherwise the same
money would be counted twice, once by name and once as the residue, and the
cancelled gate would fail by exactly the fee. This is the one non-obvious part
of the design and it is asserted three ways (below).

Also read the deduction into the cap: **"already refunded" now means the wallet
credits plus the deductions**, because a deduction spends the customer's money
as surely as a credit does. `order__refundable_kobo`, `order__cancel_split`,
`admin_issue_refund` and the funnel itself all count it.

`admin_platform_earnings_daily` gets a `refund_deduction_kobo` column, and the
revenue chart a "Kept out of refunds" series. It is income; income that is not
separable is income nobody can judge.

**The three callers that opt out.** `vendor_reject_order`,
`vendor_respond_to_order` (decline) and `orders_auto_decline_stale` pass
`{"deduct": false}`. The contract names five deducting paths and none of those
three is among them, and a customer whose stall said no — or never answered —
did nothing to be charged for. Every other caller deducts by default.

### R2 — the card path becomes deliberate (`…023`)

`admin_refund_to_source(_order_id, _amount_kobo, _reason)`. Admin only. Capped
at what was paid through Errand minus what has been refunded **or kept**. It
requires a real non-internal, non-cash payment intent on the order: a
wallet-paid order has no source and is refused `no_card_payment`.

It books the same components as the wallet path, so the settlement check is
satisfied by the same arithmetic — a `refund` `+` row so `refunded_kobo` counts
it, an `adjustment` `−` row so the wallet balance does not move (the money went
to a card, not into Errand credit), the same `refund` expense row under the same
"only when there was margin" rule, an order event, an admin audit row,
`order__record_retained` and `order_settlement_check` last inside the
transaction.

It does **not** call Paystack: nothing in the database may hold the Paystack
secret. It records the decision and the money and returns the provider reference
an operator releases it against.

### R3 — what the customer is told (`…021`, `…022`, `…026`)

`customer_cancel_preview`, `admin_cancel_preview` and `admin_dispute_preview`
each carry `destination`, `deduction_kobo` and `wallet_credit_kobo` — inherited
from `order__cancel_split` for the allowed shapes, filled in by hand for the one
branch that never reaches the split (a delivered order under dispute), and
present as nulls in the refusal shapes so a reader never has to ask which shape
it is holding. `refund_kobo` keeps its meaning: the gross figure the split
balances on and `cancel_split_mismatch` asserts against.

I added two things the contract does not name, because leaving them would have
made D1 a quiet lie the day an admin set a fee:

- **`customer_cancel_order`'s own answer** carries the same three keys. It is
  what the drawer puts a number in after the customer confirms, and it was
  returning the gross.
- **Three notifications** — `order__fail_no_runner`, `admin_cancel_order` and
  `admin_resolve_dispute` — said "₦X is back in your Errand wallet" with the
  gross. They now quote what landed and name the fee when one was kept. At a
  deduction of 0 the sentences are unchanged, which is exactly why this had to
  be fixed before anyone set one rather than after.

### R4 — the wallet is spend-only, permanently (`…024`)

`wallet.customer_withdrawals_enabled` (`false`, public). There was no such key
at all: spend-only was true by omission, and omission reads as "not yet". The
description says plainly that false is the owner's decision of 19 September
2026, not a stage.

`customer_request_payout(_amount_kobo, _bank_account_id)` exists only to refuse,
with a code that says which of the two refusals it is:

- `withdrawals_not_offered` while the key is false — the decision;
- `withdrawals_not_built` if an admin turns it on, because turning a key on does
  not conjure a payout record, a bank-account form, an approval queue or a KYC
  check for customers. The key is honoured; the refusal changes its reason and
  says exactly what is missing.

A function that only refuses is worth having because the alternative is nothing
at all, and nothing at all is what made this ambiguous. The customer app,
support and the next agent now find one answer with the reason attached.

### R5 — wallet money is rate limited (`…025`, `…026`)

Six settings; the owner's shape, "5 times in a row within 10 minutes":

| key                                       | ships |
| ----------------------------------------- | ----- |
| `wallet.topup_max_per_window`             | `5`   |
| `wallet.topup_window_minutes`             | `10`  |
| `wallet.topup_max_amount_per_window_kobo` | empty |
| `wallet.spend_max_per_window`             | empty |
| `wallet.spend_window_minutes`             | empty |
| `wallet.spend_max_amount_per_window_kobo` | empty |

All public — the app has to be able to say the limit in words. Empty on any key
turns that limit off; empty on a window turns both of that direction's limits
off, because a frequency with no window is not a limit.

One enforcer, `wallet__rate_check(_user, _kind, _amount_kobo)`, called by
`customer_start_topup` — and therefore by `payments-checkout`, which is the only
way the app reaches a top-up — and by `pay__wallet_move` when `_type = 'spend'`
and `_direction = '-'`, which is the single choke point every wallet payment
goes through. **Both call it after their own replay check**, so a retry of an
attempt already made is never what trips a limit.

A top-up is counted as a `wallet_fund` payment intent created in the window,
whatever became of it — that is the endpoint being hit, and an abandoned
Paystack page is still a hit. A retry that reuses its idempotency key is not
counted, because `customer_start_topup` replays it and creates no intent.

The refusal is `wallet_rate_limited`, with the whole picture as JSON in DETAIL
(`limit`, `window_minutes`, `max_per_window`, `used_count`, `used_kobo`,
`asked_kobo`, `retry_after_seconds`, `retry_at`) and a sentence in HINT.
`payments-checkout`'s `rpcError` already forwards both untouched; I documented
that at the call site so nobody flattens it later.

### The admin can see and change all nine keys

A new **Refunds & wallet** tab in `key-meta.ts` (prefixes `refunds` and `wallet`
map to it), nine curated entries with plain labels, editors matching each
shape — a choice for the destination, kobo for the fee and the ceilings,
integers with units and `emptyMeans` for the windows and counts, a boolean for
withdrawals — and a consequence sentence on the ones worth warning about. The
same table is in `docs/CONFIG.md`. `refund_deduction` gets a ledger label
("Kept out of refunds") and a note.

---

## Every new key

| key                                         | what it is                                                                                                                                                                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `refund-deduction:refund:<order_id>:<idem>` | the `platform_ledger` row for the fee kept out of a refund. It is the wallet refund's own key with a prefix, so the deduction and the credit it came out of are always findable together, and a replayed refund cannot write a second deduction |
| `refund-source:<order_id>:<n>`              | the `refund` `+` wallet row of a card reversal. `<n>` is that order's next source refund, allocated under an advisory lock on the order                                                                                                         |
| `refund-source-out:<order_id>:<n>`          | the `adjustment` `−` row that takes the same money back out to the card, so the wallet balance does not move                                                                                                                                    |
| `platform:refund:<tx_id>`                   | unchanged shape, reused by `admin_refund_to_source` for its expense row                                                                                                                                                                         |

Idempotency on the card path is two-layered, because the signature has no `n` to
pass: the same amount for the same reason on the same order returns the row
already written and sends nothing, and only a genuinely different partial
reversal gets the next `<n>`. Two legitimate partials are `:1` and `:2`.

---

## How I proved it

Everything below ran against the live linked project.

### The two gates that must not move

```
$ supabase db query --linked -f scripts/qa/settlement-still-balances.sql
  { "checked": 405, "failed": 0, "first_failure": "(none)" }

$ supabase db query --linked -f scripts/qa/settlement-cancelled-balances.sql
  { "checked": 253, "failed": 0, "first_failure": "(none)",
    "kept_kobo": "41415039", "kept_rows": 79 }
```

Identical to the baseline taken from `main` before the first push, `kept_kobo`
and `kept_rows` included.

### R1 and R3 arithmetic — `scripts/qa/oa-r1-refund-is-credit.test.sql`

Thirteen steps, all PASS. It sets `refunds.deduction_kobo` to ₦200 inside the
rolled-back transaction and runs every path with it on.

```
$ node scripts/qa/migration-dry-run.mjs scripts/qa/oa-r1-refund-is-credit.test.sql
✓ ran clean and rolled back · 13 rows

0  · the two settings as they ship — destination=wallet, deduction=0, refund_deduction rows platform-wide=0 — PASS
1  · customer_cancel_order at deduction 0 on E14002 — split refund 510000, credited 510000, kept 0,
     retained 30000, ledger [cancellation_retained 30000], balanced true (paid) — PASS
1b · refunds.deduction_kobo set to 20000 — reader 20000, deduction_for(1000000)=20000, with deduct:false=0 — PASS
2  · customer_cancel_order at deduction 20000 on E14008 — split refund 268000 (unchanged), credited 248000,
     kept 20000, retained 21000, ledger [refund_deduction 20000, cancellation_retained 21000],
     balanced true (paid), preview wallet_credit 248000 — PASS
2b · the deduction row's key — refund-deduction:refund:769802ae-…:cancel — PASS
3  · order__fail_no_runner at 20000 on E14009 — paid 705500, refundable was 705500, credited 685500,
     kept 20000, balanced true (paid), refundable now 0 — PASS
4  · admin_issue_refund 100,000 on delivered E14083 — credited 80000, kept 20000,
     ledger [vendor_commission 112000, service_fee 28000, refund_deduction 20000, refund -100000],
     balanced true (total) — PASS
6  · a refund of paid minus the CREDIT (ignoring the kept 20000) — raised "Refund exceeds the remaining
     refundable amount": 1128000 — PASS
6b · order__refundable_kobo counts the kept money — refundable 1128000 = paid 1228000 − credited 80000 − kept 20000 — PASS
5  · vendor_respond_to_order(decline) at 20000 on E14028 — credited 243750 in full, kept 0 — PASS
7  · customer_cancel_preview and admin_cancel_preview on E14041 — destination=wallet deduction=20000
     credit=1630000 refund=1650000 — PASS
7b · admin_dispute_preview on E14049 — destination=wallet deduction=20000 credit=70000 refund=90000 — PASS
8  · a deduction of ₦1,000,000 against a refundable 3140000 — credited 0, kept 3140000,
     ledger [refund_deduction 3140000], balanced true (paid) — PASS
```

Step 2 is the load-bearing one. `retained` is **21,000 both with and without**
the deduction, and equals the split's own `platform_kobo` — which is why
`customer_cancel_order`'s internal `cancel_split_mismatch` assertion (the split
says Errand keeps X, the ledger writer must have written exactly X) passes
unchanged. If `order__record_retained` had not subtracted the deduction rows,
that assertion would have fired before the settlement check ever got a chance.

Step 8 is the edge I was most unsure of: a deduction larger than the refund.
The wallet row is skipped entirely (the table forbids a zero-kobo transaction),
the whole refund becomes a `refund_deduction` row, the ledger carries the
idempotency instead, and the order still balances.

### R2 arithmetic — `scripts/qa/oa-r2-refund-to-source.test.sql`

Seven steps, all PASS.

```
$ node scripts/qa/migration-dry-run.mjs scripts/qa/oa-r2-refund-to-source.test.sql
✓ ran clean and rolled back · 7 rows

1 · admin_refund_to_source 50,000 on delivered card order E14084 — key=refund-source:ef7f9386-…:1,
    destination=source, provider=paystack, wallet 380750->380750, refundable 776500->726500,
    ledger [vendor_commission 66000, service_fee 16500, refund -50000], balanced true — PASS
2 · the same amount and reason again — replayed=true, same tx, 1 refund row, wallet unmoved — PASS
3 · a different amount — key=refund-source:ef7f9386-…:2, sequence=2, wallet unmoved, balanced true — PASS
4 · one kobo more than refundable — raised refund_exceeds_paid: paid 776500, already refunded 60000,
    already kept 0, refundable 716500, asked 716501 — PASS
5 · a wallet-paid order E14082 — raised no_card_payment — PASS
6 · a blank reason — raised reason_required — PASS
7 · on cancelled E13996 (basis = paid) — wallet 250450->250450,
    ledger [cancellation_retained 457000, refund -10000], balanced true (paid) — PASS
```

The wallet balance is unmoved in every one of them, which is the point: the
money went to a card.

### R2's grep gate — nothing calls it

Three separate checks, because "nothing calls it" is the whole feature.

```
$ grep -rn "admin_refund_to_source" apps supabase/functions | wc -l
0
$ grep -rln "admin_refund_to_source" supabase/migrations | grep -v 2026091900002[13] | wc -l
0
```

The repository mentions it only in its own migration `…023`, in the R1
migration's header prose, in the two proof scripts above, in the generated
`database.ts`, and in `01-CONTRACT.md`. **No app, no edge function and no other
migration.**

And from inside the database, asserted in `…023` itself so it cannot rot:

```
select string_agg(p.proname, ', ') ... where p.proname <> 'admin_refund_to_source'
  and pg_get_functiondef(p.oid) like '%admin_refund_to_source%'
→ null   (raises otherwise)
NOTICE:  R2: nothing in the database calls admin_refund_to_source
NOTICE:  R2: admin_refund_to_source is on no schedule
```

### R2, R4, R5, R6 access — `scripts/qa/oa-refunds-refusals.mjs`, over REST

22 checks, 0 failed, each signed in as the real actor with their own JWT
(admin `qa-admin@errand.test`, customer Okezie Okonkwo).

```
ok  R2 · a customer calling admin_refund_to_source is refused — 403 forbidden
ok  R2 · an admin reaches it (past the role gate, stopped by the amount) — 400 refund_amount_invalid
ok  R2 · not even the service key can push money to a card — 403 forbidden
ok  R4 · a customer withdrawal is refused with withdrawals_not_offered — 400 withdrawals_not_offered ·
       "An Errand wallet is for spending on Errand. Money in it — a top-up, or a refund — goes towards
        your next order, and it never expires. It cannot be moved to a bank, and support cannot move it either."
ok  R4 · the rider payout RPC is not a customer's back door — 400 no_runner
ok  R5 · wallet__rate_check is not reachable from a browser — 403 permission denied
ok  R5 · refunds__deduction_kobo is not reachable from a browser — 403 permission denied
ok  R5 · order__refund_deducted_kobo is not reachable from a browser — 404
ok  R5 · wallet__customer_withdrawals_enabled is not reachable from a browser — 403 permission denied
ok  R1 · a customer cannot move refunds.deduction_kobo — 403 forbidden
ok  R6 · the limit reads 5 per 1 minute for this run
ok  R6 · top-ups 1..5 inside the window are allowed — 200 redirect (×5)
ok  R6 · the sixth is refused with wallet_rate_limited — 400
ok  R6 · the refusal carries the window and when it frees up —
       {"kind":"topup","limit":"count","retry_at":"2026-09-19T04:04:45Z","used_kobo":250000,
        "asked_kobo":50000,"used_count":5,"max_per_window":5,"window_minutes":1,
        "max_amount_kobo":null,"retry_after_seconds":57}
ok  R6 · and says it in words, not a code —
       "You have started 5 top-ups inside a 1-minute window, which is the limit. Try again in 1 minute."
ok  R6 · once the window has passed, the next top-up is allowed — 200 redirect
ok  R6 · the window is back to the shipped 10 minutes
ok  R6 · the test top-up intents are deleted — 6 of 6

22 passed, 0 failed
```

R6 the contract's way: the window was moved to 1 minute (by the real admin,
through `admin_update_setting`) rather than sleeping ten, the script **waited
out the real 57 seconds** rather than faking a clock, and the setting is put
back to 10 in a `finally` so an exception cannot leave it moved. The six
unpaid top-up intents it created are deleted at the end — nothing was ever paid
and nothing is left behind.

The service-key line is the one result that changed my mind about my own test:
I first asserted the service role could reach `admin_refund_to_source` as an ops
path. It cannot — `has_role(auth.uid(), 'admin')` is false with no JWT, the same
as `admin_issue_refund` — and that is the stronger reading of R2. Every cron
job, webhook and automated task runs as that key, and none of them can push
money to a card. I flipped the assertion rather than the function.

### The other gates

```
$ node scripts/qa/prepush-migration-guard.mjs        before every push
$ pnpm db:types                                      after every push
$ pnpm typecheck                                     9 successful, 9 total
$ supabase db query --linked -f scripts/qa/internal-function-grants.sql
    5 rows, all pre-existing and known-good (admin__runner_billing_state,
    admin__setting_num, admin__settlement_components, hours__timezone,
    order__owns_dispute_folder). None of my eleven new functions appears,
    so every one of them is locked to service_role.
```

### The UI I changed, looked at

Admin only; both shots taken on port 3091, server stopped afterwards.

- `.qa/shots/oa-refunds-settings-1280.png` — the new **Refunds & wallet** tab,
  nine keys, correct values (`Errand credit`, `₦0`, `Off`, `10 minutes`,
  `5 top-ups`, `not set` ×4), Public badges on the seven public keys and none on
  the two private ones.
- `.qa/shots/oa-refunds-settings-360.png` — same tab at 360; the tab strip
  scrolls, the cards stack, no horizontal overflow.
- `.qa/shots/oa-refunds-revenue-1280.png` — "Kept out of refunds" in the
  Earnings-by-lever legend, zero everywhere, chart unbroken.

---

## What I deliberately did not do

- **I did not make `refunds.destination = 'source'` push money automatically.**
  The owner's decision is that a card reversal is a deliberate act. The key
  decides what the admin dialogs propose (R3 carries it to them); the automatic
  paths always credit the wallet. Its description says so in as many words, so
  it is not a switch that quietly does nothing.
- **I did not apply the deduction to a card reversal.** On that path the admin
  types the exact figure that is to reach the card, so the amount asked for is
  the amount sent.
- **I did not touch `runner_request_payout` or `vendor_request_payout`.** They
  are riders' and stalls' money, a different question with a different answer.
  I only proved a customer cannot use one as a back door.
- **I did not change any refund amount, percentage, cap or split.** The
  `cancel_split` assertions, the stage table and `order__cancel_split`'s returned
  `refund_kobo` are all untouched.
- **I wrote no app screens.** A1–A4 are wave B's. What I did write in `apps/` is
  the settings registry for my own keys (the contract requires it), the ledger
  label for my own ledger source, and the revenue column that source needs —
  none of which is a screen.

## What surprised me

1. **The deduction has to come off `cancellation_retained`, not be added to it.**
   `order__record_retained` computes Errand's share as the residue — paid minus
   refunded minus the stall minus the rider minus the rider's outlay. Reducing
   the refund automatically inflates that residue by the fee, so writing a
   `refund_deduction` row as well would have booked the same money twice. It is
   invisible at a deduction of 0, and it would have shown up as a
   `cancel_split_mismatch` on the first live cancel after an admin set a fee.
   Subtracting the deduction rows there is the single line that makes the whole
   design balance.
2. **The `refund` ledger row has to stay at the GROSS amount.** My first instinct
   was to book the expense at what actually left. It has to be the gross, so
   that `-gross + deduction + net_credit = 0` and a delivered order's drift
   stays zero. Booking the net would have been "obviously right" and wrong by
   exactly the fee.
3. **`settle__errand_goods` writes the errand change directly rather than through
   the funnel** — a deliberate choice made in an earlier build because
   `admin__refund_to_wallet` keys on a hash it could not dedupe. It meant the
   customer's own change could never accidentally have a fee taken out of it.
   An accident of an old decision, but a fortunate one.
4. **Three customer-facing sentences quoted a number that was about to stop being
   true.** Nothing in the contract pointed at them; they only surface once the
   deduction is non-zero, which is to say never during this build and always
   afterwards. Worth the extra migration.
5. **A refusal-only RPC is worth writing.** `customer_request_payout` does
   nothing but raise. It is still the most useful thing I shipped for R4,
   because "there is no such function" and "the answer is no, permanently, and
   here is why" are indistinguishable from the outside until you write the
   second one down.
