# Fix-first build — findings

Anything you discover that is not your item: a bug, a risk, something the plan
got wrong, something another agent is about to get wrong. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Lifecycle] I committed a QA fixture to the live catalogue by running a rollback-only test directly, and cleaned it up — 2026-09-16

`scripts/qa/catalogue-reads.test.sql` inserts a `QA sold-out shelf item` into
`inventory_items` (line 56) and relies on `scripts/qa/migration-dry-run.mjs` to
roll it back. Its header says so; I ran it with `npx supabase db query --linked -f`
anyway, three times (about 01:28, 11:40 and 11:41 UTC on 2026-09-16). Each run
committed one zero-stock, `is_available = true` item on Eke Market Fresh, which
customers could see as a sold-out shelf line in the meantime. All three rows are
deleted (ids `11a15fbd…`, `17799c1a…`, `95753470…`; the table has only update
triggers, so the inserts wrote nothing else), and the test passes 14/14 under the
harness with no row left behind. What I would do: make every `*.test.sql` that
writes refuse to run outside the harness, for example a first statement
`do $$ begin if current_setting('qa.dry_run', true) is distinct from 'on' then raise exception 'run me through migration-dry-run.mjs'; end if; end $$;`
with the harness prepending `set local qa.dry_run = 'on';`. A warning in a header
is exactly as strong as it was this morning.

### [Lifecycle] "Reinstate" asks for `open`, which F1 now refuses for a stall that was never approved — 2026-09-16

`vendor-status-confirm.tsx` and both callers (`vendors-table.tsx:244`,
`vendor-header-actions.tsx:95`) reinstate a suspended stall straight to `open`.
After `20260915000010` that raises `kyc_not_approved` when the stall's KYC is not
approved (admin now shows it as a sentence, `apps/admin-web/src/lib/actions.ts`),
and for an approved stall it still bypasses the rule F2 set up — the owner
performs the act of opening. What I would do: reinstate to `closed`, with the
copy "visible again; the owner opens it". Not done here because it changes an ops
flow nobody decided on.

### [Lifecycle] No admin control moves a stall from `pending_review` to `closed` except approving its KYC again — 2026-09-16

The status menu offers only Suspend and Reinstate. So a stall approved with
"Approve without making the stall visible" is made visible by approving again on
the KYC tab with the box clear (`admin_review_kyc` accepts an already-approved
row). The checkbox's help text says exactly that. If ops wants a "Make visible"
action it must call `admin_set_vendor_status(…, 'closed')`, never update
`vendors` directly (plan F3 guard rail).

### [Lifecycle] `hours.platform_open/close` are displayed by nothing either — 2026-09-16

Q19 labels them "display only, not enforced" (`20260915000015`). Grepping every
app for `platform_open`/`platform_close` finds only `key-meta.ts`: no customer,
vendor or runner screen reads them. They are public settings a future screen
could show; today they do nothing at all. Either show them where a customer
decides to order, or drop them in a later settings sweep.

### [Lifecycle] The admin vendors list is wider than a 1280px viewport — 2026-09-16

`/vendors` at 1280×900 has `document.documentElement.scrollWidth` 1357: the
table's columns push the whole page 77px sideways (no inner scroll container
takes it). Visible in `reports/lifecycle/admin-vendors-row-menu-1280.png`, where
opening a row menu scrolls the page. Pre-existing; the F9 change only swapped a
menu item.

### [Lifecycle] The vendor "subscription has lapsed" banner is cramped at 360px — 2026-09-16

On `/onboarding` as Nkechi's Pot at 360px the banner puts a ~110px text column
beside the Renew button, eleven lines tall
(`reports/lifecycle/vendor-approved-closed-360.png`). Stacking the button under
the text below `sm` would fix it. Not touched.

### [Lifecycle] `RejectedBanner` still links `mailto:support@errand.ng` — 2026-09-16

`apps/vendor-pwa/src/components/onboarding/state-screens.tsx:123`. F15 (Apps)
replaces the vendor app's `mailto:` with the WhatsApp and phone links; this file
is one I edited for F2, so flagging it in case it is not on Apps' list. I did not
change it, to keep out of F15's way.
