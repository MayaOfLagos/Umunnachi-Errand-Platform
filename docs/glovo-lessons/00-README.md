# Glovo lessons — what the tour and the reading turned into

Two days of looking at Glovo (and, through Techpoint, Chowdeck) from every
side, judged against our own code by agents that read the files, and written
up as two plans the product owner can act on.

## The sources

| File                                                      | What it is                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/reference/glovo-lagos-tour-2026-09-15.md`           | The customer web app in Lagos, toured signed in: home, category, store, product, search, profile, support centre, Prime, and the money and policy mechanics from the FAQ.                                                                                                                        |
| `docs/reference/glovo-vendor-onboarding-2026-09-15.md`    | How a vendor gets onto Glovo and Chowdeck: Techpoint's impersonation investigation (all nine images described), Glovo's partner site for Nigeria (sign-up form, fees, the three tools, GoDroid and Pelican mechanics, Top Performers, promotions, support), and a side-by-side table against us. |
| `docs/reference/vendor-onboarding-as-built-2026-09-15.md` | A path-and-line map of our own vendor flow the same day: creation, KYC, gating, catalogue, money, order handling, support, and where docs and code disagree.                                                                                                                                     |

## The plans

| File                           | Scope                                                                                                                                                    | How it was made                                                                                                                                                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `01-four-sides-plan.md`        | Customer, vendor, runner, admin/ops and cross-cutting, from the customer tour.                                                                           | 5 analysts + a completeness critic produced 98 ideas; a verification panel judged each under three lenses (fit for Umunnachi, already-have or contradicts a decision, economics and ops risk); 95 survived; one synthesis wrote the tiers. |
| `02-vendor-onboarding-plan.md` | The stall owner's journey: application, verification, activation, catalogue, daily operation, money, performance, support, and the admin work behind it. | 6 analysts (one hunting integrity defects) + a critic produced 126 ideas; the same panel; 121 survived; one synthesis wrote Fix first, Quick wins, Builds, Later, Set aside, and the order of execution.                                   |

Both plans cite `path:line` for every "we have" and "we lack". Neither
reproduces Glovo, Chowdeck or Techpoint copy.

## How to read them

Start with the vendor plan's **Fix first** (fifteen defects, several of them
money) and the four-sides plan's **"What the sweep found that is not a feature
at all"** (the built-and-never-wired table and its nine live defects). The two
lists overlap on purpose: the commission cascade that settlement ignores, the
admin-created stall that is live before anyone has looked at it, and approval
that never opens the stall appear in both, found from two directions.

Then the quick-win sweeps: each plan's Tier 1 is one branch of small, mostly
copy-and-one-function changes. The builds after that are contract-and-agents
builds in the shape of `docs/care-build/`.

The sequencing constraints the plans call load-bearing:

- The four-sides plan: the cancellation money build and dispatch-that-keeps-
  looking before anything that promises a refund; nobody-at-the-door only after
  care-in-admin closes the `admin_resolve_dispute` seam; no promotions
  machinery until the delivery-fee lever has shipped and been measured.
- The vendor plan: F4 before F5 (the settlement assertion must not start
  firing on delivered orders while the give-back rule is still changing); F6
  before anything that quotes a rate; F1 and F2 before B1 (no public
  application form until an approved stall is neither silently live nor
  verified-and-invisible).

## Work in progress

- **Fix-first build**, started 2026-09-15: F1–F15 from the vendor plan and
  Q17, Q19, Q20 from the four-sides plan. Brief, contract and task files in
  `docs/fix-first-build/`. The contract records the supervisor's decisions
  and three corrections to the plan.

## Provenance

The workflow scripts live in the session's `workflows/scripts/` directory
(`glovo-ideas-*.js`, `vendor-onboarding-ideas-*.js`); every agent was Opus.
The machine has four CPUs, so a workflow runs two agents at a time; verifying
one idea per agent per lens was six hours, and the panel-of-five batches are
what made it an hour. The runs were interrupted once by the session limit and
resumed from cache.
