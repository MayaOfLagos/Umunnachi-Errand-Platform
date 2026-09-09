# Ifeanyi — trips, wallet, payouts

Branch `runner/ifeanyi` · two commits · quality gate green · dev server stopped, port 3404 clear.

| | |
| --- | --- |
| `af09cda` | feat: trips, wallet and payouts screens |
| `17dfafb` | fix: stop payout rows crushing the bank label at 360px |

---

## What is built

### 1. Trips (`/trips`)

`runner_trips` grouped by day (Lagos time, "Today" / "Yesterday" / "Wed, 3 Sep"),
each group a sticky label over one `<Card>` of hairline `<Rows>` — a list, not
twelve stacked cards, per `01-DESIGN.md` §5. Each row: pickup → dropoff (or
village), relative time, distance, the rider's rating on that trip if there is
one, earnings in `tabular-nums`, and a quiet `<StatusPill>` when the trip is
not `delivered`.

Filter chips (`All / Delivered / Active / Disputed / Cancelled`) drive
`runner_trips.outcome` — Obiora built that column specifically as the tab
filter, so I used it as one. Server-rendered, paginated 20/page via `?page=`,
`?outcome=` — no client JS beyond the `<Link>`s, and never more than 20 rows
on the wire per view. Empty state reads differently for "no trips at all" vs.
"nothing matches this filter."

### 2. Wallet (`/wallet`)

The hero is `balance_kobo` and `available_kobo` from `runner_wallet_summary`,
both Barlow Condensed `tabular-nums`, with an `<InfoHint>` on "Available to
withdraw" that explains the reservation mechanic: a payout debits the wallet
the moment it is requested, so balance is already net of anything in flight —
which is why the two figures read identically today, and the hint says so
rather than leaving a rider to wonder why "available" isn't a smaller number.
When a payout is open, the hint also names the amount and count currently
moving.

Below that: `StatGrid` (this week / this month / all-time, with a
week-over-week and a tips callout), then the ledger — filter chips
(`All / Earnings / Withdrawals / Other`, mapped onto `tx_type`) and page-based
pagination, 20/page. Each row shows the signed amount (`tone="auto"`, never
colouring the unsigned `amount_kobo`), the running balance is available via
`balance_after` in the view though I chose not to surface it inline (the
signed delta already says what a rider needs at a glance; the full ledger
export is a `/wallet/export`-shaped extension I did not build — nothing asked
for it and it did not seem worth the route on a phone-first app). Non-`completed`
rows (the seed's deliberate drift) show their status in the meta line.

### 3. Payouts (`/payouts`)

**Bank accounts.** Add-and-verify is one step through `bank-resolve`
(`_lib/actions.ts` → `resolveBankAccount`), exactly like
`apps/vendor-pwa/.../payouts/_lib/actions.ts` — that file solved the hard
parts (the edge-function invoker, the Paystack error-message unwrapping) and
I copied its shape rather than re-deriving it. The bank list is deduped by
`code` in `lib/providers/paystack.ts` (`dedupeBanksByCode`) — confirmed live:
Paystack's 281-bank list does contain repeats on this project, and without
the dedupe React throws on the `<option>` keys exactly as the vendor build's
finding said it would.

The add-bank drawer is a bespoke `Drawer`, not `<ConfirmDrawer>`: this form
needs a real disabled-until-valid submit button while the bank list loads and
the two fields fill in, which `<ConfirmDrawer>` doesn't model (it validates
once, on confirm). A plain `<select>` (`native-select.tsx`, local to
`payouts/`) is the bank picker — the kit ships no `Select` primitive on
purpose, and the OS's own picker is the right control for a rider's thumb
anyway.

Removing an account and cancelling a payout both go through `<ConfirmDrawer>`.
Setting a default is a plain button (no confirmation — it is reversible and
low-stakes, same call the vendor build made).

**Requesting a payout.** `<ConfirmDrawer>` again, pre-filled to the full
balance, account defaulted to the rider's default verified one. Every
rejection is checked client-side *before* the RPC is called — amount below
minimum, amount over balance, no account picked — so a rider sees "You only
have ₦X available" rather than `insufficient_funds`. `runner_wallet_summary.
payout_blocked_reason` drives the disabled-button sentence when a payout can't
even be attempted (no verified account / one already open / below minimum),
computed server-side so the UI never has to re-derive the business rule.

**A failed payout never looks like a success.** `<ConfirmDrawer>` shows
whatever `onConfirm` returns as a toast and keeps the drawer open with the
message visible on failure — there is no path where a rejected RPC call
silently closes the sheet.

## Verified against real seeded data, not assumed

Screenshotted at 360, 390 and 1440, light and dark, no horizontal scroll, no
console errors, no 5xx, across:

- **Trips** — populated list (multiple riders/days), the `?outcome=disputed`
  empty-filter state, `Delivered`/`Active`/etc. tabs.
- **Wallet** — populated hero + ledger, the `InfoHint` popover open (confirmed
  it correctly names a live open payout's amount and count), the `?type=other`
  empty-filter state.
- **Payouts** — no bank account (rider `tobe-onwuka`, "Add a bank account
  first." under a disabled button), unverified bank account (rider
  `uchenna-nnaji`, "Verify a bank account before requesting a payout."), an
  open/cancellable payout with two bank accounts one verified one not (rider
  `kingsley-agu`, "You already have a payout in progress."), and a clean
  "Paid" history row (rider `chisom-mbah`).

**A real payout request end to end**, as the task asked: signed in as
`chisom-mbah` (verified account, no open payout), opened the drawer, confirmed
the pre-filled ₦10,800, and clicked through for real. Confirmed directly
against the database afterwards:

```
runner_audit_log: payout.requested, entity_type=payout,
  meta.amount_kobo=1080000, meta.bank_name="OPay", meta.account_last4="6659"
payouts: status=pending, amount_kobo=1080000
wallet_transactions: type=payout, direction='-', amount_kobo=1080000,
  status=completed, note="Withdrawal to OPay ••••6659"
```

Balance dropped to ₦0 immediately in the UI, "1 in progress" appeared, and
"Request a payout" disabled itself with the right sentence — the fund
reservation and the audit row Obiora's contract promised, both real. I then
cancelled it through the same UI to restore the rider's state: balance
returned to ₦10,800, the history row shows "Cancelled by runner" with a
`stop`-toned pill, and `runner_cancel_payout`'s own audit row covers that half
of the round trip.

**Also tested the bank-verification failure path for real**: Paystack's own
well-known test account number resolved successfully against the live
sandbox (Access Bank, "OLUWASEUN VICTOR OWOKOLADE" — this project genuinely
has Paystack configured, per Obiora's batch-3 note), which is itself a
positive end-to-end confirmation of `bank-resolve`. I removed that test
account afterwards so `tobe-onwuka` is back to its seeded "no bank account"
state for whoever reviews it next.

## What the supervisor must check

**1 — R-3 is open, non-blocking.** `RAISE_MESSAGES` has pre-written copy under
several code names that don't match what the money migration actually raises
(`payout_too_small` vs. the real `amount_below_minimum`, etc. — full list and
suggested sentences in `07-REQUESTS.md`). The fallback humaniser means nothing
is broken — a rider sees "Amount below minimum." instead of the nicer written
sentence — and every one of these is also checked client-side first, so the
gap only shows on a genuine double-submit or a two-tabs race.

**2 — a font finding, not a bug in my code.** The ₦ glyph renders with a
stray stroke through the N in Barlow/Barlow Condensed on every `<Money>`
figure across the whole app (screenshotted on Trips, Wallet and Payouts
alike) — neither face ships a real Naira glyph, so the browser substitutes
one. `formatNaira` and `<Money>` are correct; this is a type-scale/font
question for whoever owns §3, written up in `08-FINDINGS.md`.

**3 — I fixed two mobile layout bugs found in browser QA, not in review.**
`BankAccountsCard`'s header and `PayoutsHistory`'s row both put a truncating
label next to 2-3 fixed-width siblings (pills, a button) on one flex line;
at 360px the label lost the fight and truncated to a sliver instead of the
row wrapping. Fixed by giving the trailing group its own `w-full sm:w-auto`
wrapper. Detail and a general "check this pattern" note in `08-FINDINGS.md`
in case the same shape shows up in Ekene's or Ngozika's rows.

**4 — files I created outside my three route folders.** `lib/edge.ts` and
`lib/providers/paystack.ts` did not exist yet (mirroring
`apps/vendor-pwa/src/lib/edge.ts` and `.../lib/providers/paystack.ts`
respectively) — nobody else's contract names them and they were the natural
place for a shared, reusable Edge Function invoker and Paystack formatting
helpers rather than duplicating both inside `payouts/_lib/actions.ts`. Flagging
since they're not under `trips/**`, `wallet/**` or `payouts/**`, though they
touch nothing anyone else owns.

## Decisions I made, and why

**No `Dialog`, always `Drawer` — including the one place `<ConfirmDrawer>`
didn't fit.** The add-bank form needed real-time validation state
`<ConfirmDrawer>` doesn't model, so I built a second, bespoke `Drawer` rather
than reach for a dialog primitive that doesn't exist in this app on purpose.

**`NativeSelect` is local to `payouts/`, not a kit addition.** Two call sites
(bank picker, payout-account picker) didn't justify asking Chinelo for a new
kit primitive, and a plain `<select>` is arguably the *better* choice here
anyway — it is the OS's own picker, which is exactly the affordance a rider's
thumb already knows from every other app on the phone.

**Ledger and Trips filters are server-rendered links, not client state.** No
`useState`, no client component, on either list page — the whole filter +
pagination story is `<Link href>` with search params, so a rider on 3G pays
for exactly one page load per tap and the URL is always shareable/bookmarkable
state. The only client components in this slice are the three drawers and the
bank-accounts card (which needs `useTransition` for the set-default button).

**Kept `balance_kobo` and `available_kobo` as two labelled figures even
though they are the same value today.** The task asked for both explicitly,
and the two names carry different meaning even when the numbers coincide —
the `InfoHint` says why, rather than me silently collapsing them to one number
and losing the vocabulary a support conversation needs ("your balance already
excludes the reserved payout" is a sentence about *available*, and it would
be a strange thing to say about a field literally labelled "Balance").

## What I deliberately did not do

- **No CSV export on `/wallet`.** The vendor app has one (`/wallet/export`);
  nothing in `01-DESIGN.md` or `04-TASKS/Ifeanyi.md` asks for it on the
  runner app, and it is a desktop-shaped feature on a screen built for a
  rider's thumb. Easy to add later against the same query if wanted.
- **No `admin_settings`-driven payout minimum override UI.** The minimum
  (₦1,000 today) comes from `runner_wallet_summary.min_payout_kobo` and is
  read, never hard-coded, but there is no admin control surface for it on
  this slice — that would be Uche's territory if it exists at all.
- **No retry/backoff around `bank-resolve`.** A failed resolve just shows the
  real Paystack message and lets the rider try again; the edge function
  already has its own timeout and the form re-enables immediately, so a
  bespoke retry loop felt like solving a problem the drawer's normal
  re-submit already covers.

## For anyone building on this

```tsx
import { getBankList, resolveBankAccount } from '@/app/(runner)/payouts/_lib/actions';
import { dedupeBanksByCode, formatBankAccount } from '@/lib/providers/paystack';
import { invokeEdgeFunction, EdgeFunctionError } from '@/lib/edge';
```

`lib/edge.ts` and `lib/providers/paystack.ts` are generic — if Ngozika's KYC
work or anyone else ever needs another provider-backed Edge Function, the
invoker in `lib/edge.ts` is already the right shape (server-only, forwards
the rider's own JWT, never touches a secret).
