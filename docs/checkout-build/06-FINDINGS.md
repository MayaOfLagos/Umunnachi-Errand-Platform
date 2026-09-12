# Checkout build — findings

**The platform owner asks for this file specifically.** Anything you discover that is not your job: a bug in code you were not sent to fix, an improvement you made unasked, a product idea, something in the contract that is wrong or dangerous, or something another agent is about to get wrong.

**Do not fix things outside your slice.** Write them down and keep moving. The one exception is a change so small and obviously correct that describing it takes longer than doing it — make it, and log it anyway.

```
### [your-name] one-line title
What you saw, where (`file:line`), what you would do, and how confident you are.
```

---

### [supervisor] There is no customer wallet top-up
Only `admin_adjust_wallet` and the refund path write a customer balance. "Pay with Errand wallet" therefore works only for a customer who already has one. Ekene owns this; flagged here so nobody else assumes it exists.

### [supervisor] Saved addresses have no table
The checkout fixture shows saved addresses; the schema has only `orders.dropoff_*` text columns and a geography point. Nneka is building `customer_addresses`.

### [Nneka] The `db push` failure hands the next agent a command that would corrupt the shared history
When a migration is applied to the shared project but missing locally, the Supabase CLI does
not just refuse — it prints a suggestion:

```
supabase migration repair --status reverted 20260912000001
```

On a one-database, eight-agent build that is a loaded gun. It rewrites
`supabase_migrations.schema_migrations` on the **shared** project to claim a migration that
really did run never ran, and the next `db push` would then try to apply it again over a
schema that already has its tables and types. Four of the six of us are going to meet this
message over the next day, at the moment we are most impatient to push.

Worth a line in `02-GUIDELINES.md` under the push rules: *the CLI will suggest
`migration repair --status reverted`; never run it. The mismatch is a git problem, and the
fix is to get the missing file onto `main`.* I have written it into `05-REQUESTS.md` for now.
Confidence: high — reproduced with `db push --linked --dry-run` at 2026-09-12.

### [Nneka] `dropoff.village_id` in the `place_order` payload lets a client choose its own surge multiplier
Contract §2 has the client send `dropoff.village_id`. `pricing.surge_zones` is keyed by
village name or id (`20260911000002_pricing_engine.sql:195-228`), and `quote_order_pricing`
trusts `_village_id` when it is given — its boundary and nearest-village fallbacks only run
when the argument is null (`:395-422`). So a client that names a village outside the surge
zone pays the un-surged delivery fee for a delivery inside it.

It ships harmless: `pricing.surge_zones` is `{}` today, so every multiplier is 1.0. It stops
being harmless the first time an operator types a surge zone into the settings editor,
which is precisely when nobody will be looking at this code.

`customer_addresses` does not have the hole — `address__village()` derives the village from
the point on every write and ignores any `village_id` in the payload, and that is why
`customer_add_address` documents `village_id` as ignored. **Ifeoma**: the same treatment in
`place_order` would close it — derive from `dropoff.lng/lat`, or from the saved address's
own `village_id`, rather than passing the client's value through to
`quote_order_pricing`. I have not touched `place_order`; it is yours. Confidence: high on
the mechanism, low on whether it matters before surge zones are configured.

### [Nneka] The customer app has no server-action wrapper, and five slices are about to want one
`runner-pwa` has `runnerAction` (`src/lib/actions.ts`) and the vendor app has its
equivalent: parse with zod, resolve the caller, run, `revalidatePath`, return
`{ ok, data } | { ok, error, code }`, with raise-code translation in one file. The customer
app has none, so my `_lib/address-actions.ts` hand-rolls the small part of it I needed.

Ekene, Somto and Adanna will each need the same thing within a day. I deliberately did not
build a shared `customerAction` because five agents editing one new framework file in five
worktrees is a worse problem than five small duplicates — but somebody should own
consolidating it after the merges, and the runner version is the model. Confidence: high.

### [Nneka] `customer-pwa` had no toast library at all
`00-BRIEF.md` §6 says the customer app uses `react-hot-toast`, and it was not in
`apps/customer-pwa/package.json` — only runner and vendor had it. I added it (^2.6.0, the
version the other two pin) and `src/components/ui/toast.tsx`, mounted once in the customer
layout above the bottom nav. Flagging because it touches `pnpm-lock.yaml`, which every
other agent will also be editing: expect a small conflict there and take both sides.

### [Nneka] `menu_items_public_read` hides sold-out items, which a cart has to handle rather than assume
`menu_items_public_read` (`20260905000005_vendors.sql:162`) selects only
`is_available = true` from vendors whose `status = 'open'`. So an item that sells out, or a
vendor that closes for the evening, simply stops coming back from a `select ... in (ids)` —
it does not come back with `is_available = false`.

That is the right policy, but it means any surface holding item ids over time cannot tell
"withdrawn" from "sold out" from "vendor closed", and must treat all three the same. The
cart does: `reconcile()` drops the lines the database no longer returns and the page says
so, rather than letting `order__validate_cart` refuse the whole order at the Place order
button. **Chinaza and Adanna**: worth knowing before either of you caches an item id.
Confidence: high, read from the policy.

