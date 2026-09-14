# Phase 4 — orders

Worktree `C:\Users\DELL\errand_app-wt\customer-orders`, branch `customer/orders`, port 3033.

Two screens. The list, and the detail with its timeline. The detail is the
screen a customer looks at most while money is in flight, so it inherits the
home screen's live-order language exactly: the orange rail, the eyebrow stage
label, the thin progress bar. Read `components/active-order-banner.tsx` first
and make the timeline the long form of it.

## List — `app/(customer)/orders/(list)/`

Two groups: in flight (rail cards, same anatomy as the banner, ETA when
known) and past (quiet rows: tint tile with the category icon, title, date,
total in `tabular-nums`, the stage as a muted pill). Filters, if the page has
them, become chips on the system. Empty state keeps its copy. `loading.tsx`
matches.

## Detail — `app/(customer)/orders/[id]/`

Top: the rail card as a header (stage eyebrow, title, ref, ETA / blurb).
Then the timeline from `buildTimeline`: a vertical rail in `orange-500` to
the current step and `cream-200` after, each step a dot + label + time,
the current step's dot pulsing (`animate-pulse-soft`), the rider's name and
"Call" / "Track" where the page already has them. The map (`tracking-map.tsx`)
keeps its behaviour, gets the hairline and radius. Items as the collapsed
"3 items · ₦12,400" row that expands. Payment summary as the quiet list.
Actions the page already has (cancel, rate, tip, dispute) keep their server
actions and their confirmations — those confirmations are drawers on mobile
and must stay drawers. `loading.tsx` matches.

## Gates

- Harness at 360/390/768/1280 for `/orders` and for the detail of: the
  signed-in customer's awaiting-payment order, one delivering order, one
  delivered order. `scripts/qa/customer-login.mjs --list` and `--who` get you
  the right customer; the loop script's E14560 is a completed one.
- The timeline's current step is visibly the current step at 360.
- No confirmation is a browser dialog. Grep `window.confirm` in your files: none.
