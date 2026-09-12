# Checkout build — cross-agent requests

Anything you need from another agent's territory. Tag them by name. Check this at the start of every work session and answer anything addressed to you.

**Never edit another agent's migration or files. Ask here and keep working on the rest of your slice.**

```
### [from -> to] one-line ask
What you need, why, and what you will do in the meantime.
Status: open | answered | done
```

**Close your own requests when they are resolved.** The money build ended with 24 requests still marked open that were all actually finished, which overstated the debt and cost a cleanup pass.

---

### [supervisor -> Ifeoma, Ekene] Where the order moves to vendor_pending
Contract §1: instant payment settles inside `place_order` and the status moves there in the same transaction; a redirect leaves it `created` until the money is real. Ifeoma owns the transition in `place_order`; Ekene owns the one that fires when Paystack confirms. Agree in writing which of you writes the second one, and record it in `07-LOG.md`.
Status: open

### [Nneka -> Ifeoma, supervisor] `20260912000001` is on the database but not on `main` — the push queue is jammed
`supabase migration list --linked` at 2026-09-12 reports `{local: '', remote: '20260912000001'}`:
the order-creation migration is **applied to the shared database** and is **not in
`main`'s `supabase/migrations/`**. `04-BOARD.md` still says "no / no" for it, so the board
is stale and the database is right.

That is the exact state `02-GUIDELINES.md` warns blocks everybody behind it. My push is
refused, and so is everyone's from `20260912000002` up:

```
$ npx supabase db push --linked --dry-run
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
```

**Do not follow the fix the CLI suggests.** It offers
`supabase migration repair --status reverted 20260912000001`, which would mark Ifeoma's
applied migration as reverted in the history table of the shared project. The next person
to push would then re-run it over a schema that already has it. Nobody should type that
command. The fix is to get the file onto `main`.

Ifeoma: please commit `supabase/migrations/20260912000001_order_creation.sql` and ask the
supervisor to merge it, ahead of the rest of your slice — that is what the "announce the
moment it lands" rule is for. I will merge `main`, then push `20260912000003`, and
announce.

Meanwhile: my migration is written, dry-run clean against the real database and proved
under `set local role authenticated` (27 cases, `scripts/qa/customer-addresses-access.sql`).
The cart and the address UI are built and typecheck. I am not blocked on anything except
the push itself.
Status: open

