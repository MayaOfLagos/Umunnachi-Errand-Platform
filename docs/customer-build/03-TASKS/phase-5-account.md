# Phase 5 — wallet, profile, notifications

Worktree `C:\Users\DELL\errand_app-wt\customer-account`, branch `customer/account`, port 3034.

## Wallet — `app/(customer)/wallet/` and `components/payment/wallet-view.tsx`

The balance in `text-display-xl-lg font-display tabular-nums` on a white
card with the hairline (the rail card language, no gradient). "Add money"
is the loud thing. Transactions as quiet rows (direction as an icon tile —
emerald in, ink out — title, date, amount `tabular-nums` with sign) grouped
by day with an `.eyebrow` date heading. `transaction-drawer.tsx` and
`top-up-drawer.tsx` are untouched — their contents were built this week and
are fine; only the rows that open them change. `loading.tsx` matches.

## Profile — `app/(customer)/profile/` and `/profile/addresses`

Header: avatar (`Avatar` size `xl`), name in `text-display-lg`, phone muted.
Then setting rows as a list with hairlines (icon tile, label, value, chevron).
The addresses page keeps `address-manager.tsx` and `address-form.tsx`
behaviour; the form fields go to the 52px input the header uses, the
primary button is the loud thing, delete confirmations stay drawers.
Sign out stays. `loading.tsx` for addresses matches.

## Notifications — `app/(customer)/notifications/`

This page renders `src/data/notifications.ts`, a fixture. There is no
notifications table. Do not restyle fiction: replace the list with an honest
empty state on the system ("Nothing yet. We will tell you here when a rider
is on the way.") and delete `src/data/notifications.ts` and
`src/data/user.ts` if nothing else imports them (grep first; the header and
sidebar no longer do). Note it in `05-FINDINGS.md` so whoever builds real
notifications knows the page is waiting.

## Gates

- Harness at 360/390/768/1280 for `/wallet`, `/profile`, `/profile/addresses`,
  `/notifications`.
- One screenshot with the transaction drawer open at 360 (unchanged drawer,
  new row behind it).
- `grep -rn "data/notifications\|data/user" src/` returns nothing.
