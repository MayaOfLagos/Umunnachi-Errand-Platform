# Customer build — the finishing sweep

Every screen of the customer app has been rebuilt or restyled once, by five
hands over one day, and the care build has since added cancel, dispute,
support and referral entry on top. A sweep now, before anyone calls it
finished: each screen looked at again by someone who did not build it,
against the contract, on the widths a customer actually holds, in every
state the data can put it in.

## What a sweep is

Not a redesign. `01-DESIGN.md` is still the contract; the sweep enforces it.
An agent on a sweep reads the screen, lists what is wrong, fixes what is
theirs to fix, and writes down what is not. A sweep that ships no fix has
either found a finished screen or not looked hard enough; the report says
which, with the evidence.

## The checklist, per screen

1. **Widths.** 320, 360, 390, 430, 768, 1280. Nothing scrolls sideways;
   nothing clips; nothing wraps into ugliness. The harness asserts overflow;
   the eye catches the rest.
2. **States.** Empty, one item, many items, loading (`loading.tsx` matches
   the settled page), error (a server action refusing), signed out where it
   applies, and every order stage the screen can show. Real data for each —
   `scripts/qa/customer-login.mjs --list` and the database say which demo
   customer holds which state.
3. **The contract.** Type scale tokens only (`grep text-\[` is empty). One
   loud thing. Hairlines not shadows. Drawers not dialogs. Lucide, no emoji.
   Tap targets 44px. `tabular-nums` on every number.
4. **Copy.** "Stall", not "vendor", to a customer. Sentences, not labels.
   Every error a customer can act on. The Igbo that was there is still
   there and still correct; none was added.
5. **Behaviour.** Every button does something. Every link resolves (no
   `/support`-style 404s). Back goes back. Focus is visible on keyboard
   navigation; every icon-only control has an `aria-label`.
6. **Honesty.** No number on the screen that is not the database's. No
   "coming soon". No fixture.
7. **Performance.** No client component that could be a server component.
   No fetch in a component that the page already fetched. Images through
   `next/image`.

## The lots

Four agents, two at a time on this machine, each in a worktree, each with a
port and a demo customer of their own, named rather than numbered: `--who <n>`
is positional and shifts whenever `care-check.mjs` mints a throwaway customer
(the login script also rotates passwords between worktrees — see
`05-FINDINGS.md`, tooling).

| Lot                       | Screens                                                                                                                | Worktree / branch / port / customer                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| A — arrive and browse     | `/login`, `/`, `/search`, `/category/[slug]`, `/vendor/[id]`, the header and nav                                       | `finish-a` / `finish/a` / 3051 / `--who "Ikenna Onwuka"` |
| B — buy                   | `/cart`, `/checkout`, `/payment/return`, `/errand/new`, the cart bar                                                   | `finish-b` / `finish/b` / 3052 / `--who "Chinwe Okoro"`  |
| C — after buying          | `/orders`, `/orders/[id]` in every stage incl. cancel and dispute, `/wallet`                                           | `finish-c` / `finish/c` / 3053 / `--who "Tobenna Nwosu"` |
| D — account and the seams | `/profile`, `/profile/addresses`, `/notifications`, `/support`, the referral entry, plus the cross-cutting audit below | `finish-d` / `finish/d` / 3054 / `--who "Amaka Chukwu"`  |

### Lot D's cross-cutting audit

- Delete the dead code the earlier phases left for exactly this moment:
  `CATEGORY_GRADIENTS`, `vendorGradient`, `itemGradient`, the `.grid-lines`
  utility, `MenuItemRow` and its skeleton, `CATEGORY_META.*.gradient` if
  nothing reads it. Typecheck proves nothing did.
- The unit-in-the-name finding (Phase 2, 5): `ProductCard` drops the unit
  when the name already ends in it.
- One pass over every `page.tsx` for a `metadata` export; every route has a
  title.
- The desktop rail's support link, the sidebar's items, and the mobile nav
  agree about what exists.

## Gates, for every lot

- Harness: every screen in the lot at all six widths, every row ✓, into
  `docs/customer-build/reports/finish-<lot>/`.
- Every state in the checklist captured at 360 and looked at.
- Typecheck; Prettier (the hook); `grep -rn "text-\[" src` empty in the
  lot's files; `grep -rnP <emoji>` empty; no `window.confirm`.
- A report in the final message: per screen, what was wrong, what was fixed
  (commit), what was not and why, with the screenshot that shows it.

## Frozen, still

`components/ui/*`, `components/layout/*`, the layout, the Tailwind config,
`globals.css`, the data layer, every migration and RPC. A sweep agent who
finds a fault in a frozen file writes it in `06-REQUESTS.md` with the
screenshot and the fix they would make; the supervisor applies it on `main`
the same hour and tells every lot to merge.

## Done - 2026-09-14

All four lots merged the same day (`2edd581` B, `d60dc63` A, `19cbbc8` D, `49842bb` C) with their requests
applied on `main` (`26ea5f6`, `90725e3`, `cf7831d`, `e77826a`). Closing run on `main`: 30/30 harness rows
at 360 and 1280 with a seeded cart and the HTTP-status check, home 1,516px, `loop-end-to-end` E14671,
`care-check` green, and every source gate at zero. The reports are in `reports/finish-a` to `finish-d`;
the decisions the sweep forced are in `06-REQUESTS.md` and `01-DESIGN.md` (chips 40px; the centre tab
keeps "Errand"; a narrow no-break space after the naira sign; `cn` taught the type scale).
