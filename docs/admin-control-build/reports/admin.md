# Admin-Apps — the admin can see and edit all of it

Branch `ac/admin`, worktree `C:\Users\DELL\errand_app-wt\ac-admin`, from `main` at `a00ca89`.
Items **U1–U8: all shipped and proved**. No migration was written. Written 2026-09-19.

Wave A made thirteen new settings and changed several more. This wave makes every one of them
visible and editable in admin with a plain label and an editor that matches its shape — and takes
the last business numbers out of admin's own code.

---

## 1. Commits

| Hash      | Subject                                                                         |
| --------- | ------------------------------------------------------------------------------- |
| `be0d656` | U1, U2: every setting has a label and an editor that matches its shape          |
| `dff6794` | U4: the sidebar's Support and Feedback links are settings, and empty hides them |
| `0abb6d0` | U3: the referral programme is set up where the referrals are                    |
| `915893b` | U5: plans, features and the featured listing all come from the database         |
| `0368cb1` | U6: the cancel dialog and the dispute dialog say what the money does            |
| `eb017cc` | U8: the last numbers admin wrote down for itself                                |
| _(final)_ | the proofs, the screenshots and this report                                     |

## 2. What each item did

**U1 — a label and a real editor for every key.** The registry gained the **43 keys it had never
met**: the 20 the audit found editable only as raw JSON under a machine-made label, and every key
wave A added. Each has a plain name, a sentence saying what it means, and — where changing it costs
somebody something — a consequence the editor shows before you save.

Three new groups: **Plans & billing** (the defaults that apply when no plan does, the two grace
periods, the four lock lists and the three feature universes), **Disputes**, **Market days**. Every
prefix in the table now maps to a tab (`payments`, `errands`, `service`, `score`, `billing`,
`disputes`, `market`, `auth`, `admin`, `kyc`), so a key a migration seeds lands where somebody would
look for it rather than on "Other". `payouts.*` moved to Payments — a payout minimum applies to
stalls as well as riders — while `payouts.instant_enabled`, which is rider-only, stays on Runner.

Five editors are new, because a list is not JSON and a map is not JSON:

| Editor        | Keys                                                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| checklist     | the four lock lists (ticking out of `admin_billing_features`, never a list written in this app), `referral.qualifying_order_types`, and the three feature universes read-only |
| money list    | `payments.topup_presets_kobo`, `orders.tip_presets_kobo` — typed in ₦, stored in kobo, lowest first, empty allowed                                                            |
| choice        | `billing.default_mode`, `billing.runner_default_mode`, `referral.min_order_basis`                                                                                             |
| date          | `market.eke_epoch_date`                                                                                                                                                       |
| email, domain | `support.email`, `admin.support_email`, `admin.feedback_email`; `payments.fallback_email_domain`                                                                              |

**An admin can now clear a setting.** A blank field saves the empty **string**, never a JSON null:
`admin_update_setting` refuses a SQL NULL and PostgREST turns a JSON `null` into exactly that, so
`null` can never reach the row (DB-2's finding). Without this, "no limit" on active orders,
"never lapses" on a referral and an unbought support domain were all unreachable from this page.
`""` and null read as "not set" everywhere, and the editor says what leaving a field blank does.

Two bounds came from wave A rather than from a guess: `dispatch.grade_points` is capped at **999**
per grade (one less than a distance band's weight of 1,000, which is what stops a grade beating
distance — DB-2's finding), and its consequence now states the derived plan-boost ceiling instead of
the old literal 2.

**U2 — the secret guard at a word boundary.** `SECRET_KEY_PATTERN` is the same expression as
`admin__secret_shaped_key`: `(^|[._-])(api[_-]?keys?|secrets?|tokens?|passwords?|smtp)([._-]|$)`.
`payments.paystack_secret_key`, `smtp.host` and `x.access_token` are still refused;
`billing.feature_keys` and its two siblings are not. The red alert telling an operator to delete
three real settings and "rotate whatever it held" is **gone**. The three lists are shown in full,
marked **Read-only**, with a "See the list" button instead of "Edit" and a sentence saying why —
mirrored in the row, the dialog and the server action, so nobody meets `setting_read_only` from the
database.

**U3 — the programme is set up where the referrals are.** A card at the top of `/referrals` holds
every `referral.*` setting: the master switch always in view, the other eight behind one button.
They are rendered by the same row component and saved through the same dialog and the same RPC as
Settings → Referrals, so **no second copy of any label, bound or consequence exists** and the two
screens cannot disagree. A settings write revalidates `/referrals` as well.

The two reward statuses K1 added have labels: `over_cap` reads **"Friend paid · referrer over cap"**
in warning tone — a conversion, not a void, because the friend WAS welcomed — and `expired` reads
**"Lapsed"**. `reward_kobo` means the referrer's reward on every row now, so the table and the sheet
show the friend's own bonus beside it instead of one figure meaning two things. "Rewards paid" sums
`paid_kobo` over settled referrals, which is both sides from the wallet rows: `reward_status =
'paid'` alone missed every welcome bonus paid while the referrer was over the cap.

**U4 — the sidebar's two links are settings.** They were `mailto:` addresses on `errand.ng`, a
domain nobody has bought. They read `admin.support_email` and `admin.feedback_email`, resolved in the
layout (the sidebar is a client component) and passed in; both ship empty, so **neither link is
drawn**, and the whole group disappears when both are. `lib/admin-settings.ts` is the reader every
surface outside `/settings` uses — React `cache()`, and no fallback of its own.

**U5 — plans, features and the featured listing come from the database.** The two hand-written
feature lists in `labels.ts` are gone. The plan editor, the per-stall switches and the per-rider
switches tick out of `admin_billing_features`, so the editor can no longer offer a key nothing
enforces or miss one a migration added. A feature with no reader cannot be ticked on or granted (the
RPCs answer `feature_not_in_use`), but a plan that already sells one keeps it — code does not
silently take away what a stall or rider is paying for — and `/plans` says which features those are
and which plans carry them, which was F55's open question.

The dispatch boost's ceiling is `admin_dispatch_boost_ceiling()` — derived from
`dispatch.grade_points`, **9** today — not the literal 2 the field used to name; the field says the
ceiling moves when the grade points do, and that a runner plan's boost only counts while
**Priority dispatch** is ticked.

The admin star is a **per-stall featured grant**, shown beside the plan: featured listing is one row
on the vendor's Account tab with both halves — what the admin granted, and what the plan gives —
because the catalogue reads either since DB-2's `20260918000031`. The row menus say "Grant a
featured listing" / "Withdraw the featured grant", and the toast says what withdrawing does and does
not do, since a stall on Pro stays featured. The copy states, twice, that featured only breaks a tie
inside a distance band (ADR-004).

The **"Plans & billing" settings tab** is U1's `billing` group: 13 keys, the four lock lists with
checklist editors and the three universes read-only.

**U6 — both money dialogs say what the money does.** The cancel dialog shows K5's repayment of the
rider's own outlay as its own line, and says when only part of what they recorded can be repaid (the
rest being above the errand budget the customer authorised, or above what they paid). The dispute
dialog asks `admin_dispute_preview` on open and whenever the figure settles, and shows the stall's
food, the rider's trip, the rider's outlay, Errand's service and the refund — every figure the
server's, none recomputed. When the admin's figure is larger than the table's it says so and says
where the extra comes from. **Delivered** is offered only when the order really was settled: on a
never-settled one the RPC refuses it, so the option is disabled with the reason rather than failing
on submit. The refundable ceiling comes from the preview instead of the order row.

**U8 — the last numbers admin wrote down for itself.**

- The fleet table called a rider stale after a literal **90 s** while dispatch used
  `dispatch.location_freshness_seconds`, so ops could read a rider as online whom dispatch was
  already skipping. It reads the setting, and flags nobody when it cannot be read.
- The orders flag tooltips said "more than 10 minutes" and "for two hours" in a constant. Those are
  `orders.ready_pickup_timeout_minutes` and `orders.stale_hours` since DB-2's `20260918000032`, and
  `vendor_slow` has a setting too. All three are read once in the layout and shared through a
  context, because the badge appears on four screens and inside a table whose columns are a module
  constant. With no numbers to hand the tooltip names the rule instead of a figure.
- The refund-stage alias is gone: it mapped `runner_offered`/`runner_accepted` onto
  `ready_for_pickup` and `en_route` onto `picked_up`, which is exactly what K4 stopped the server
  doing. A stage with no row shows **100**, not 0 (defect 18).
- `pricing.vendor_commission_pct` no longer falls back to a literal 10 — an expression that also
  turned an admin's deliberate **0%** into 10.

**U7 — "Needs the owner".** A panel at the top of Settings, computed from the rows themselves
(`ownerMustSet` in `key-meta.ts`), listing what is a placeholder or empty when it should not be.
Seven rows today, each linking to its editor: the support phone and WhatsApp while they hold
`+2348012345678`, the three empty contact addresses, the Paystack fallback domain while it is
`errand.ng`, and the Eke date with who set it. **No new table** — a row leaves the panel the moment
the value stops being a placeholder, with no second place to remember to update.

## 3. Every setting wave A added or changed, and where an admin finds it

| Key                                   | Tab                               | Editor                               |
| ------------------------------------- | --------------------------------- | ------------------------------------ |
| `referral.enabled`                    | Referrals + the `/referrals` card | on/off                               |
| `referral.qualifying_order_types`     | Referrals + the card              | checklist                            |
| `referral.min_order_basis`            | Referrals + the card              | choice                               |
| `referral.partial_reward_at_cap`      | Referrals + the card              | on/off                               |
| `referral.pending_expiry_days`        | Referrals + the card              | days, empty = never                  |
| `cancellation.refund_pct`             | Cancellation                      | map, nine stages, each its own row   |
| `payments.fallback_email_domain`      | Payments                          | domain, empty allowed                |
| `payments.topup_presets_kobo`         | Payments                          | money list                           |
| `dispatch.granted_boost`              | Dispatch                          | points                               |
| `orders.stale_hours`                  | Timings                           | hours                                |
| `orders.accept_warning_minutes`       | Timings                           | minutes                              |
| `orders.max_active_per_customer`      | Timings                           | orders, empty = no limit             |
| `orders.ready_pickup_timeout_minutes` | Timings                           | minutes                              |
| `score.grade_thresholds`              | Dispatch                          | map                                  |
| `score.platinum_min_trips`            | Dispatch                          | trips                                |
| `score.fast_decline_seconds`          | Dispatch                          | seconds                              |
| `service.radius_km`                   | Pricing                           | km                                   |
| `auth.otp_sms_template`               | Support & brand                   | multi-line text, `{code}` checked    |
| `support.response_time_text`          | Support & brand                   | text, empty allowed                  |
| `kyc.review_turnaround_text`          | Support & brand                   | text, empty allowed                  |
| `support.email`                       | Support & brand                   | email, empty allowed                 |
| `admin.support_email`                 | Support & brand                   | email, empty allowed                 |
| `admin.feedback_email`                | Support & brand                   | email, empty allowed                 |
| `runner.delivery_photo_required`      | Runner & cash                     | on/off                               |
| the four `billing.*locked_features*`  | Plans & billing                   | checklist, live keys                 |
| `billing.*_feature_keys` (three)      | Plans & billing                   | read-only                            |
| the nine "not in use yet" rows        | their own tabs                    | labelled and explained, none deleted |

## 4. Proofs, as the QA admin through the UI (`scripts/qa/admin-control-admin.mjs`)

`node scripts/qa/login.mjs --base http://localhost:3083` once, then the harness. **Every check
passed.** Every value this run changed is read back through the **service role** — the proof is what
landed in the row, not what the screen said — and put back, with the restore asserted in a `finally`
that never forgets a key (so a run that dies half way cannot leave the next run a bad baseline).

### `--only edits` — one setting of every editor kind, changed live and put back

| What it proves                                                                                  | Result |
| ----------------------------------------------------------------------------------------------- | ------ |
| `admin.support_email` ships empty, and the sidebar draws **no** mailto link                     | PASS   |
| typed an address through the editor → the row holds `"ops@errand.qa"`                           | PASS   |
| the sidebar then draws exactly one mailto link, to that address                                 | PASS   |
| **emptied it through the editor** → the row holds `""`, not null (the DB-2 finding)             | PASS   |
| clearing it hides the link again                                                                | PASS   |
| `orders.max_active_per_customer` "" → `2` → "" (integer with an empty meaning)                  | PASS   |
| `billing.default_mode` → `subscription` → back (choice)                                         | PASS   |
| `market.eke_epoch_date` → `2026-09-13` → back (date)                                            | PASS   |
| `payments.topup_presets_kobo` ₦1,500 typed → `150000` kobo stored → back (money list)           | PASS   |
| `billing.locked_features_when_lapsed` offers **11 live** vendor keys; analytics unticked → back | PASS   |
| `billing.vendor_feature_keys` offers no editor at all, and says why                             | PASS   |
| the "delete these credentials" alert is gone from Settings                                      | PASS   |
| "Needs the owner" is at the top of Settings instead                                             | PASS   |
| `referral.enabled` switched off **from `/referrals`** → the card says what that does → back     | PASS   |
| `referral.qualifying_order_types` unticked **from `/referrals`** → `["vendor_order"]` → back    | PASS   |
| no console or page errors on either screen                                                      | PASS   |
| every touched key is exactly as the run found it                                                | PASS   |

Settings edited live and put back: `admin.support_email`, `orders.max_active_per_customer`,
`billing.default_mode`, `market.eke_epoch_date`, `payments.topup_presets_kobo`,
`billing.locked_features_when_lapsed`, `referral.enabled`, `referral.qualifying_order_types`.

### `--only shots` and `--only opens` — every changed screen at 360 and 1280

Screenshots in `docs/admin-control-build/reports/admin/`, every one looked at. The width check
compares `documentElement.scrollWidth` with **the viewport width the harness set**, never with
`window.innerWidth` — under mobile emulation the window grows to fit its content, so the innerWidth
check can never fail (the contract's harness note).

| Screen                                                                    | 360 | 1280 |
| ------------------------------------------------------------------------- | --- | ---- |
| `/settings` (Needs the owner, the new tab strip)                          | ✓   | ✓    |
| `/settings?tab=billing` / `referrals` / `market` / `disputes` / `timings` | ✓   | ✓    |
| `/referrals`, and with the programme card expanded                        | ✓   | ✓    |
| `/plans` (the "2 features on sale do nothing yet" alert)                  | ✓   | ✓    |
| the plan dialog (live feature keys, the derived boost ceiling)            | ✓   | ✓    |
| `/runners`, a rider's Billing tab                                         | ✓   | ✓    |
| a stall's Account tab (the featured grant row)                            | ✓   | ✓    |
| an order, and a disputed order                                            | ✓   | ✓    |
| the cancel dialog with its preview loaded                                 | ✓   | ✓    |
| the dispute dialog with the split preview loaded                          | ✓   | ✓    |
| the checklist editor, and a read-only feature universe                    | ✓   | ✓    |

The two money dialogs wait for the preview to arrive before the shutter, rather than for a guess at
how long the RPC takes: a screenshot of three skeletons proves nothing. The dispute shot shows
E14002 paying the stall ₦21,500 for the food it cooked, Errand ₦300 and the customer ₦800, with
**Delivered disabled** and the reason in its place.

## 5. Gates

| Gate                                   | Output                                        |
| -------------------------------------- | --------------------------------------------- |
| `pnpm --filter admin-web typecheck`    | clean (`tsc --noEmit`, no output)             |
| `pnpm --filter admin-web lint`         | **No ESLint warnings or errors**              |
| `admin-control-admin.mjs --only edits` | ALL CHECKS PASSED — 39 checks                 |
| `admin-control-admin.mjs --only shots` | ALL CHECKS PASSED — every screen, both widths |
| `admin-control-admin.mjs --only opens` | ALL CHECKS PASSED — 8 checks                  |
| Prettier                               | the pre-commit hook ran on every commit       |

**Typecheck is not enough on its own, and this build proved it.** A `'use server'` module may export
only async functions; I had put the write's zod schema and its revalidate paths beside the action,
`tsc` and `next lint` were both clean, and every admin route answered a full-page build error. The
first thing that told me was a screenshot. Written up in `04-FINDINGS.md`.

## 6. Findings and requests

Four findings in `04-FINDINGS.md` (the `'use server'` trap, `admin_runner_directory` answering the
service role with nothing, "Needs the owner" having no author for a row a migration wrote, and the
customer app still counting an over-cap referral as the referrer's win — W1). One request in
`05-REQUESTS.md`, to PWA-Apps: the `""`-clearing rule, what `reward_kobo` means now, and the three
billing keys that became public.

## 7. The list the owner still owes an answer to

Seven rows, and the admin app now asks for them by name rather than leaving them in a document:

1. **The support phone** and **2. the support WhatsApp** — both still `+2348012345678`, the demo
   number (F28).
2. **`support.email`** — empty, so no support email is offered to any customer, stall or rider.
3. **`admin.support_email`** and **5. `admin.feedback_email`** — empty, so the admin sidebar draws
   neither link. All three need a domain Errand owns (F49).
4. **`payments.fallback_email_domain`** — still `errand.ng`, which nobody has bought. Every
   phone-only customer's Paystack receipt goes to a domain Errand does not control.
5. **`market.eke_epoch_date`** — set to 2026-09-09 by a QA admin on the day it was seeded. Nobody has
   confirmed with the market that it really was an Eke day, and every market-day price counts from it
   (F37).

Two more the owner can now answer with a tick rather than a migration: **vendor Pro sells
`priority_dispatch` and Runner Pro sells `surge_access`, and neither does anything** — `/plans` says
so, and unticking them is one click.

## 8. Not done, and why

- **No migration**, as the contract says. Nothing needed one.
- **The cancel dialog's K5 repayment line has no screenshot showing an amount**, because there is no
  cancellable custom errand with a recorded spend on the project today (DB-1's K5 proofs cancelled
  the ones there were, and a cancelled order has no preview). The line is wired and typed from
  `errand_spend_kobo` / `errand_spend_recorded_kobo`; DB-1 proved the figures themselves through
  REST. The dialog is screenshotted with its ordinary preview loaded.
- **The audit's G.3 "could" items (C1–C9)** are the next build, per the contract — including
  `referral.never_ordered_days`, which is why `/referrals` still says "never ordered" at a literal 30
  days in `flags.ts` (DB-1's finding).
- **The settings row descriptions are clamped to two lines** by the Item block, as they have always
  been; the full sentence is in the editor. Only the "Needs the owner" reason is unclamped, because
  there the sentence is the row.
