# Cancel-split build: Split-Apps report

Branch `split/apps`, worktree `C:\Users\DELL\errand_app-wt\split-apps`, from `main` at `afa78c7`. `main`
(with `split/db`, `66d79de`) was merged in at `061a7ee`, with no conflicts. Items U1 to U4 from the contract, plus
U5 and U6, which the coordinator assigned during the build. All six are shipped and proven against the real
database. I wrote no migration. Written 2026-09-18.

## Commits

| Commit    | Subject                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| `6c6e4a7` | U1: the cancel drawer renders the server's split, against a stub for now          |
| `48361ca` | U2: the stall is told what a cancellation paid it                                 |
| `360f103` | U3: the rider is told what a cancellation paid them for the trip                  |
| `057c8cc` | U4: admin names the food share and shows where a cancelled order's money went     |
| `dd77bf1` | U1 on the real preview: stub deleted, drawer proven against live orders           |
| `07c4b0b` | U2, U3, U4 proven on real cancels; the settings page fits 360                     |
| `23f627f` | Outside U1-U4: the admin cancel dialog quotes admin_cancel_preview (became U5)    |
| `061a7ee` | Merge branch 'main' into split/apps                                               |
| `746090a` | U5: the admin cancel dialog holds Confirm when the preview refuses                |
| `1a28950` | U6: wallet histories name a cancellation's share                                  |
| `12583a8` | U6 proven on the stall's wallet; the label fits 360                               |
| `6844255` | U6 proven on the rider's wallet; U3 re-proven on the final orders                 |
| `ad639fd` | U1 proven end to end: two cancels through the drawer, one refusal                 |
| `1e92ddb` | U5 proven on a refused errand; the override hides when there is nothing to change |
| `4d7ef8e` | Split-Apps findings and requests                                                  |
| (this)    | this report                                                                       |

## The stub, and when it went away

I built U1 against a typed stub (`lib/cancel-preview.stub.ts`, the brief's table). It was called only when
PostgREST answered `PGRST202` (no such function). Split-DB applied `20260917000010`/`011` while my first
screenshot run was going. From E14077 onwards that run was already rendering the real function. At `dd77bf1` I
ran `pnpm db:types` (the output matched `split/db`'s `database.ts` exactly), deleted the stub, and
`lib/cancel-preview.ts` now calls the typed RPC and nothing else. After the merge, `db:types` again matched
`main` exactly. The first attempt failed with a transient `LegacyGenTypesUnexpectedStatusError` and left an
error string in the file; I restored the file and ran it again. Every proof below is against the real database.

## U1: the customer cancel drawer

`orders/[id]/_components/cancel-order.tsx`, `lib/order-care.ts`, `lib/cancel-preview.ts`,
`lib/order-actions.ts`, `lib/format.ts` (`formatNairaExact`), `orders/[id]/page.tsx`.

- The page asks `customer_cancel_preview` only when a cancel is offered. It passes the result to the drawer,
  which asks again when it opens (`previewCancel`) and holds the Cancel button until the fresh answer arrives.
  No preview means no drawer.
- The description says what has already happened at this stage, naming the stall and the rider. The panel
  shows the exact amount back: "Everything you paid" or "Of the ₦X you paid", with kobo when there are any. One
  line then says where the rest goes, with amounts: the stall "for the food it prepared" (or "for getting your
  order ready" for a pharmacy or shop), the rider "for the trip", and what "stays with Errand as its fees".
  That way the four figures add up to what the customer paid. An unpaid order says nothing was charged. A
  cash order says "You were paying cash at the door".
- A refusal replaces the whole drawer. `errand_already_bought` shows: "This errand cannot be cancelled now.
  {Rider} has already bought your goods with their own money…", a "Message support about this errand"
  button (to `/support?order=REF`) and Close. There is no reason picker and no cancel button. Any other
  refusal shows the server's hint.
- `refundPctKey`, `refundPct`, `refundKobo` and `isUnpaid` are deleted, and `CancelResult.refundPct` is gone.
  No number that a setting owns appears in any copy.

**Proven** (`scripts/qa/split-apps.mjs customer`, real function, 360 + 1280, the customer's own JWT). Every
non-zero figure that `customer_cancel_preview` returned is on the drawer:

| Order  | Stage                       | Drawer                                                                  |
| ------ | --------------------------- | ----------------------------------------------------------------------- |
| E14493 | created (unpaid)            | "Nothing has been charged for this one…"                                |
| E14935 | vendor_pending              | ₦12,200.35 back, "Everything you paid"                                  |
| E14079 | preparing                   | ₦10,950 back; ₦9,750 to Chef Obinna's Grill                             |
| E14936 | preparing                   | ₦6,700.35 back; ₦5,500 to the stall                                     |
| E14682 | ready_for_pickup            | ₦3,400.35 back; ₦8,800 to the stall                                     |
| E14077 | runner_offered (groceries)  | ₦1,575 back; ₦2,400 to Oyeagu Provisions "for getting your order ready" |
| E14078 | runner_accepted (pharmacy)  | ₦2,400 back; ₦9,600 stall, ₦1,000 Emeka Ude, ₦300 Errand                |
| E14937 | errand, rider bought ₦2,500 | the refusal drawer, support button                                      |

**End to end** (`split-apps.mjs confirm`, 360): E14935 and E14936 were cancelled by tapping the drawer's own
button. On E14935 the refund row was ₦12,200.35 and on E14936 ₦6,700.35, each equal to the drawer. E14936's
`cancel-vendor:` row was ₦5,500, also equal to the drawer. Both toasts repeated the refund. After a reload,
E14936 says "You cancelled", "₦6,700 is back", and the trigger is gone. These orders were staged by
`scripts/qa/split-apps-live.mjs` as my own demo customer (`split-apps@customer.errand.demo`, magic-link
sessions, so no one's password rotated), walked by Chef Obinna's Grill and rider 4 (Kingsley Agu). E14937 was
then delivered: the rider was repaid ₦2,500 at settlement, the order is balanced, drift 0.

## U2: the stall is told what it received

`vendor-pwa`: `orders/[id]/page.tsx` reads the owner's own `cancel-vendor:<order_id>` row
(`wallet_tx_self_read`). `components/orders/cancellation-card.tsx` shows "Paid to you for the food you
prepared" beside "Refunded to the customer", then "**You received ₦X for the food you prepared.** It is in
your wallet now, and no commission was taken from it: a cancelled order is not a sale. The customer's refund
came out of what they paid, not out of your wallet." With no row, the card says "Nothing was added to or
taken from your wallet." When the order tells us why, it says so: the stall turned it down, no runner could be
found, or the order was cancelled before the stall accepted. The "(50% of the order)" text is gone.

**Proven** as Chef Obinna's Grill (`split-apps.mjs vendor`, 360 + 1280): E14916 (₦5,500), E14917 (₦8,800),
E14858 (₦5,500), E14859 (₦8,800), E14860 and E14862 (admin cancels, ₦8,800 each). E14750, a fix-second cancel
with no row, shows "Nothing was added".

**Vendor support topic**, "A customer cancelled an order I had already started", now reads:

> A customer can cancel until the runner collects the order. If they cancel before you accept it, they get
> back everything they paid and nothing reaches you — you had not started.
>
> Once you have accepted it, you are paid for the food you prepared. The customer gets back only part of what
> the food cost and the rest comes to you. How much depends on how far the order had got; the share at each
> stage is set by Errand and is the same for every stall.
>
> That money lands in your wallet the moment the order is cancelled, with no commission taken, because a
> cancelled order is not a sale. The order leaves your live tabs and moves to History, and the order page
> shows exactly what you received and what the customer got back.
>
> If you turn an order down, or no runner can be found for it, the customer gets everything back and nothing
> is paid to you. If a cancellation still leaves you out of pocket, call us — that is exactly the kind of
> thing support is for.

## U3: the rider is told what they were paid

`runner-pwa/(runner)/delivery/cancelled/[id]/page.tsx` reads the rider's own `cancel-runner:<order_id>`
row. When there is one, a well shows "Paid for the trip ₦X" under the RPC's own message, which now says "You
were paid ₦X for the trip.", followed by "It is in your wallet now, with nothing taken off it." With no row
there is no money line.

**Proven** as Chisom Mbah (360 + 1280): E14859, E14860, E14917 and E14930 (₦925.35 each) and E14923 (errand,
₦611.10). E14862, where the rider reported a problem, has no row and no money line.

**Runner support topic**, "The order I was carrying was cancelled". The line "Nothing is taken off you and
nothing is added" is replaced by:

> If the customer or Errand cancels after you have accepted the job, you are paid for the trip, straight into
> your wallet, with no commission taken. The cancelled screen shows what you were paid.
>
> There is no trip payment when the stall turns the order down, when you had reported a problem with it,
> when Errand refunds the customer in full, or on a cash order, where nothing had been paid through Errand
> yet. Nothing is ever taken off you for an order somebody else cancelled.

## U4: admin settings and the money trail

- `key-meta.ts`: the label is now "Share of the food refunded, by cancellation stage". A new optional `help`
  is shown in place of the stored description on the settings row, in the editor and in search. It says the
  setting is the share of the items subtotal, that the rest pays the stall, and gives the fee rule in words:
  fees come back in full until a rider accepts; after that the rider is paid for the trip (never more than
  the delivery fee) and Errand keeps the service fee and the rest of the delivery fee; everything comes back
  before the stall accepts; an errand's budget always comes back; and "Ready for pickup" also prices the two
  rider stages. The consequence line reads "every point less refunded is paid to the stall instead". The
  Cancellation tab description and the "Kept on cancellations" note no longer say the recipient is
  undecided.
- The money trail (`orders/[id]/money`) no longer calls a cancelled order "Not settled yet". It says whether
  the cancellation balances. It lists Refunded to the customer, Paid to the stall, Paid to the rider and
  Kept by Errand, and compares their sum with Paid through Errand, all from `settle__components`. Any
  settled-order component that is not zero is also listed. In the wallet table, the stall's and rider's
  credits are labelled "Cancelled: paid for food prepared" / "…for the trip".

**Proven** as the QA admin (360 + 1280) on E14858, E14859, E14862, E14917, E14923, E14936 and E14750. For
example, E14859: 2,250 + 8,800 + 925 + 275 = 12,250 paid; E14923 (errand): 4,030 + 611 + 500 = 5,141. I also
proved the settings row and editor. At 360 the settings page was 657px wide, both before and after my
change, because the credential warning's key names did not wrap. I fixed it with one class; the page is now 360.

## U5: the admin cancel dialog (assigned mid-build)

`components/orders/cancel-order-dialog.tsx` calls `admin_cancel_preview` (`previewCancelOrder`,
`order-actions.ts`) when it opens and again whenever the override settles. It shows Paid through Errand,
Refund to the customer, Paid to the stall / the rider and Kept by Errand, or the refusal hint. The override
is now labelled "Refund a different share of the food" and is hidden on a refused order. Confirm is held
while the preview loads and whenever it refuses. For that I added an optional `confirmDisabled` prop to the
shared `ConfirmDialog` (additive). `refundKoboFor` and `wasPaid` are deleted. `refundPctFor` stays, used only
as the override's placeholder. `errand_already_bought` is translated for the admin.

**Proven** as the QA admin, never confirming: E14079 and E14078 show exactly the preview's figures. With the
override at 100, everything comes back and there is no stall or rider line. On E14937 the hint is shown, and
Confirm stays disabled with a reason and CANCEL typed (360 + 1280).

## U6: wallet histories name a cancel share (assigned mid-build)

Both wallet pages ask `wallet_transactions` (the person's own rows) which rows on screen carry the
`cancel-vendor:` / `cancel-runner:` key. The views were not changed.

- Stall (`vendor-pwa/wallet`, `lib/cancel-share.ts`): the row shows a "Cancellation" badge and "Food
  prepared" ("Order prepared" for a non-kitchen), with the order link. The CSV export says "Food prepared,
  cancelled order". The "Delivered orders only" hints now read "Includes pay for cancelled orders", because
  `vendor_wallet_summary` counts these credits.
- Rider (`runner-pwa/wallet`): "Trip, cancelled order", with the order ref.

**Proven**: as Chef Obinna's Grill, E14916 (+₦5,500) and E14917 (+₦8,800). As Chisom Mbah, E14917 (+₦925.35)
and E14923 (+₦611.10), with 8 rows named on the page. All at 360 and 1280.

## Gates

| Gate                                                                                       | Result                                                    |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `pnpm --filter customer-pwa exec tsc --noEmit -p tsconfig.json`                            | exit 0, no output                                         |
| `pnpm --filter vendor-pwa exec tsc --noEmit -p tsconfig.json`                              | exit 0, no output                                         |
| `pnpm --filter runner-pwa exec tsc --noEmit -p tsconfig.json`                              | exit 0, no output                                         |
| `pnpm --filter admin-web exec tsc --noEmit -p tsconfig.json`                               | exit 0, no output                                         |
| `grep -rniE "\bstub\b\|cancel-preview.stub\|stubCancelPreview" apps`                       | none                                                      |
| `grep -rnE "refundPctKey\|refundKoboFor\|refundPct(\|refundKobo(\|isUnpaid\|wasPaid" apps` | none                                                      |
| `pnpm db:types` after the merge                                                            | identical to `main` (0 diff lines)                        |
| `split-apps.mjs customer` E14079, E14078, E14077, E14682, E14493                           | ALL CHECKS PASSED (re-run with the corrected width check) |
| `split-apps.mjs customer` E14935, E14936, E14937                                           | ALL CHECKS PASSED                                         |
| `split-apps.mjs confirm` E14935, E14936                                                    | ALL CHECKS PASSED                                         |
| `split-apps.mjs vendor` E14916, E14917, E14858, E14862, E14750                             | ALL CHECKS PASSED                                         |
| `split-apps.mjs runner` E14917, E14923, E14930, E14862                                     | ALL CHECKS PASSED                                         |
| `split-apps.mjs admin` E14936, E14917, E14923 (and E14858, E14859, E14862, E14750)         | ALL CHECKS PASSED                                         |
| `split-apps.mjs admin-cancel` E14937, E14078 (and E14079)                                  | ALL CHECKS PASSED                                         |
| `split-apps.mjs wallet` 3073 E14916, E14917 / 3074 E14917, E14923                          | ALL CHECKS PASSED                                         |
| `split-apps.mjs support` 3073 and 3074                                                     | ALL CHECKS PASSED                                         |
| `split-apps-live.mjs finish` (E14937)                                                      | delivered; balanced true, reimbursed 250000, drift 0      |

The harness's first width check compared `scrollWidth` with `innerWidth`, which mobile emulation widens to
fit the page, so it could not fail. It now compares with the requested viewport, and every mode above was
re-run with it. I looked at every screenshot I refer to. There are no page or console errors on any page.
`settlement-still-balances.sql`, `loop-end-to-end.mjs`, `care-check.mjs` and the migration guard belong to
Split-DB (I wrote no migration). Their outputs are in `reports/split-db/`.

## Screenshots, `docs/cancel-split-build/reports/split-apps/` (102)

Customer: `customer-drawer-{E14077,E14078,E14079,E14493,E14682,E14935,E14936,E14937}-{360,1280}`,
`customer-confirm-{E14935,E14936}-{before,after}-360`, `customer-confirm-E14936-reloaded-360`.
Vendor: `vendor-cancel-card-{E14750,E14858,E14859,E14860,E14862,E14916,E14917}-{360,1280}` (+ `-card`),
`vendor-wallet-{E14916,E14917}-{360,1280}`, `vendor-support-topic-{360,1280}`.
Runner: `runner-cancelled-{E14859,E14860,E14862,E14917,E14923,E14930}-{360,1280}`,
`runner-wallet-{E14917,E14923}-{360,1280}`, `runner-wallet-trip-row-360`, `runner-support-topic-{360,1280}`.
Admin: `admin-money-{E14750,E14858,E14859,E14862,E14917,E14923,E14936}-{360,1280}`,
`admin-settings-cancellation{,-editor}-{360,1280}`, `admin-cancel-dialog-{E14078,E14079,E14937}-{360,1280}`,
`admin-cancel-dialog-{E14078,E14079}-override100-{360,1280}`.

## Left on the shared database

- My demo customer `split-apps@customer.errand.demo` ("Adanna Splitapps", `demo: true`), funded by the QA
  admin through `admin_adjust_wallet` ("QA: split-apps browser proofs float").
- E14935 (cancelled at vendor_pending, refunded in full), E14936 (cancelled at preparing: refund ₦6,700.35,
  stall ₦5,500), E14937 (errand, delivered, rider repaid ₦2,500). Rider 4 (Kingsley Agu) was put online at the
  pickup for E14937's offer, the way `cancel-split.mjs` does it.
- No other order was cancelled or changed. Every other screen was opened read-only.

## Findings and requests

Filed in `04-FINDINGS.md` and `05-REQUESTS.md`:

- the rider's "Paid to you" totals leave out cancel trip pay (request: a `runner_earnings_summary` term);
- the stall's week/month now include cancel shares (hint fixed);
- the customer cancel FAQ does not mention bought errands;
- the earlier harnesses' width checks could not fail;
- the admin settings overflow (fixed);
- a cancelled order's page names the refund, not where the rest went;
- the additive `confirmDisabled` on the shared `ConfirmDialog` (for information).

## Not done

- **A cash order in the drawer.** No live cash order was in a cancellable state, and cash was not reachable
  from my staging customer. The branch ("You were paying cash at the door…") is covered only by the preview's
  `paid_kobo: 0` and by E14493's unpaid case, which has the same zero.
- **The admin order detail's "Money" card** (`order-cards.tsx`) still shows only "Refunded"; the stall and
  rider shares are on the Money trail page it links to. I read the contract's "money view" as that page.
