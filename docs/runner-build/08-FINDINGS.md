# Findings — runner build

The most valuable document in this build. Write here whenever you learn
something the next person would otherwise rediscover the hard way: a gotcha, a
real bug you found and fixed, a pattern worth copying, a dead end worth avoiding.

Format:

```
## <date time> · <You> · bug | gotcha | pattern | decision
**One-line claim in bold.** Then the detail: what you saw, why it happens, and
what to do about it.
```

Be generous. A finding that saves someone an hour has paid for itself.

---

## 2026-09-09 12:20 · Chinelo · bug
**`import { Slot } from 'radix-ui'` costs 53 kB per route unless Next is told to optimise it.** The `radix-ui` package (and `lucide-react`) is a barrel: one named import pulls the whole index into that route's graph. On `/unauthorized` — a page with one icon and one button — the client bundle was **54.3 kB**. Adding

```js
experimental: { optimizePackageImports: ['lucide-react', 'radix-ui'] }
```

to `apps/runner-pwa/next.config.js` took the same page to **802 B**. Next rewrites the barrel import into a deep one at build time; it does this for a list of known packages by default, and neither of these was being caught here.

Two things follow. **For this build:** it is already in the runner app's config, so you get it for free — but if you add another barrel dependency, check the route size in the build output before you move on. **Worth checking on `main`:** `apps/vendor-pwa` and `apps/admin-web` import from `radix-ui` and `lucide-react` the same way and have no `optimizePackageImports` entry, so they are probably carrying the same weight on every route. @main — worth a look after this merge; it is a one-line change and it is 50 kB a page.

## 2026-09-09 12:20 · Chinelo · gotcha
**`typedRoutes` means you cannot link to a route until its `page.tsx` exists.** The footer nav links to `/`, `/trips`, `/wallet` and `/account`, and the app would not compile until all four had files, because `typedRoutes: true` narrows `Route` to the union of routes that actually exist. That is why there are placeholder pages under `(runner)/` with someone else's name in a comment at the top. If you are adding a link to a route you have not built yet, either build the stub first or you will spend ten minutes reading a type error about a string literal.

## 2026-09-09 12:20 · Chinelo · gotcha
**A polymorphic `as` prop breaks on the ref type, not the props.** `<Card as="li">` failed to compile with a wall of text about `HTMLLIElement` missing an `align` property. The props are identical across `div`/`section`/`li`; only `ComponentProps<'div'>['ref']` is not assignable. Fix is one line — resolve the tag through `ElementType` (`const Tag = as as ElementType`) and keep the props typed against `div`. Do not start widening the props generic; that way lies a 40-line type.
## 2026-09-09 11:10 · Obiora · gotcha
**An audit row written immediately before a `RAISE` never lands.** PostgREST runs an
RPC in a single transaction, so `perform runner__audit(...); raise exception 'wrong_pickup_code'`
rolls the insert back along with everything else — the row does not exist, and any
counter built on it never moves. My first cut of the pickup-code throttle counted
rows that could not be there, and it looked completely fine: the RPC returned the
right error, the tests passed, and `runner_audit_log` was simply empty. There is no
autonomous-transaction escape in plain plpgsql (no `dblink`, and a `PROCEDURE` with
`COMMIT` is not reachable through `rpc/`). If you need to record a *rejection*, the
recording has to happen in a different transaction — which means the client does it,
after the raise: `runner_log_event(_action, _meta)` exists for exactly that, mirroring
`vendor_log_event`. Anyone tempted to "audit the failure too" anywhere in this build
will hit this.

## 2026-09-09 11:10 · Obiora · security
**Three runner-side RLS holes closed in `20260909000001`, all the twins of ones the
vendor build already fixed.** `runners_self_update` let a rider `PATCH /runners` on
their own row — `rating_avg`, `ratings_count`, `trips_count`, `verified_at`,
`bank_account_number`, all of it. `runner_status_self_all` (`for all using user_id =
auth.uid()`) let them set themselves `online` with no verification check, or straight
out of `suspended`, which is the entire gate `runner_set_status` exists to enforce.
And `runner_locations_self_insert` let them post location points anywhere they liked,
including while offline — `find_dispatch_candidates` picks candidates by exactly those
points, so a rider could pull offers toward a market they were nowhere near. All three
are gone; every mutation is an RPC. Verified: a signed-in rider now gets 403
`permission denied for table …` on all three writes. **If a page needs a runner field
no RPC sets, ask for the RPC — do not ask for the policy back.**

## 2026-09-09 11:10 · Obiora · gotcha
**A rider could not read their own location history.** `runner_locations` shipped with
only `runner_locations_self_insert` and `runner_locations_admin_read`, so any
`security_invoker` view joining it came back with a null last position for the rider
and a correct one for an admin — the same shape of bug that emptied
`vendor_orders_queue` last build, and just as quiet. `runner_locations_self_read` added.
Whenever an invoker view looks right for you (admin) and empty for the real user,
suspect a missing self-`select` policy before you suspect the view.

## 2026-09-09 11:10 · Obiora · pattern
**`order__caller_is_party()` is not enough for a runner with a pending offer.** It
resolves parties from `orders.runner_id`, and a rider being *offered* a job is not on
the order yet — so the vendor build's gated helpers return nothing for the one screen
that matters most, the offer takeover. `runner__can_see_order(_order_id)` adds "or you
hold a `pending`/`accepted` offer on it", and `runner_order_brief(_order_id)` is the
gated `security definer` join (stall, customer, both ends of the ride, money, load)
that `runner_pending_offers` and `runner_active_delivery` both `left join lateral`.
Coordinates come back as plain `lat`/`lng` floats — nothing in this app should ever
parse hex EWKB.

## 2026-09-09 11:10 · Obiora · decision
**`runner_active_delivery` deliberately does not expose `pickup_code`, and no view
exposes `delivery_otp_hash`.** The rider types both in from the vendor's screen and
the customer's phone; handing them to the rider's own app would make the confirmation
theatre. `requires_otp` (boolean) tells the UI whether to render the OTP field at all —
it is true only for orders that actually carry a hash, which today means diaspora
orders. Do not "helpfully" add either field to a view.

## 2026-09-09 11:10 · Obiora · gotcha
**Prettier is red on `main` for two unrelated pre-existing reasons.** `core.autocrlf=true`
on this machine gives every file CRLF while the repo's Prettier defaults to
`endOfLine: lf`, so `pnpm exec prettier --check` fails on line endings alone — pass
`--end-of-line auto` to see the real issues. What is left is `scripts/seed-demo.mjs`
and `scripts/create-admin.mjs`, genuinely unformatted since they were written;
`--write` on the seed is a 3,040-line diff that destroys the dense one-line data
tables. Do not "fix" it, and do not let a red gate on those files make you think you
broke something. R-2 in 07-REQUESTS.md.

## 2026-09-09 11:50 · Obiora · gotcha
**Adding a column to `kyc_requirements` silently breaks vendor onboarding unless you
fix four readers in the same migration.** `vendor_kyc_progress`, `admin_kyc_queue`,
`admin_kyc_answers` and `vendor__kyc_summary` all `cross join public.kyc_requirements`
with no discriminator, because until now there was nothing to discriminate on. The
moment nine runner questions land in that table, every vendor gains nine requirements
they cannot answer and `can_submit` goes false for all of them — no error, no failing
test, just every vendor quietly locked out of onboarding. Each of the four got
`subject = 'vendor'` added to its filter in `20260909000004` and nothing else, and
`vendor_save_kyc_answer` got the same predicate on its lookup so a vendor cannot answer
a runner question by key. If you add anything else to a table that something
cross-joins, go and find the cross-joins first.

## 2026-09-09 11:50 · Obiora · gotcha
**`v_changed := v_changed || 'display_name'` on a `text[]` throws 22P02 at run time.**
Postgres resolves `||` between an array and an untyped literal to `anyarray || anyarray`
and tries to parse the string as an array literal ("malformed array literal:
\"display_name\""). It compiles fine and only fails when the branch actually runs, so a
code path you did not exercise will look healthy. Use `array_append(arr, 'x')`, or cast
the literal. Bit `runner_update_profile`, caught by testing every branch rather than the
happy one.

## 2026-09-09 11:50 · Obiora · decision
**A seeded live offer gets a 600-second window, not the real 20.** `dispatch.offer_ttl_seconds`
is 20, which is the right number for a rider glancing at a phone on a bike and a useless
one for anybody testing: the offer is dead long before a dev-mode route finishes
compiling. The seed re-arms the two demo offers as its literal last write (against a
clock read *after* everything else, per the vendor build's finding about `NOW` going
stale during a multi-minute run) and gives them 600 seconds. The countdown ring still
counts down and still expires — it just survives the page load.
`node scripts/qa/runner-offer.mjs --ttl 20` mints one at the real TTL when you want to
test the expiry path, and `--who N` / `--clear` cover the rest. Re-seeding to get another
offer takes 2m34s; the script takes two seconds.

## 2026-09-09 11:50 · Obiora · gotcha
**Do not write `runners.bank_*` any more — a trigger will turn it into a junk account.**
`20260909000003` moves any write to `bank_name` / `bank_account_number` /
`bank_account_name` into `runner_bank_accounts` as an **unverified legacy** row and nulls
the columns, exactly as the vendor side does. The seed used to set those three fields on
every rider, which after the migration would have given all ten an unverified account
nobody asked for, on top of the real ones. Same applies to anything else that still
INSERTs a runner with bank details.

## 2026-09-09 11:50 · Obiora · pattern
**Signing in as a rider, and getting a job in front of them.**
`node scripts/qa/runner-login.mjs` (`--list`, `--who N`, `--no-verify`, `--base`) writes
`.qa/runner-state.json` for Playwright, using the same `@supabase/ssr` cookie encoding as
`vendor-login.mjs`. Every seeded rider has a QA email identity, so `--who` reaches the
suspended one, the one with no bank account, the one mid-KYC, and so on without
re-seeding — `--list` prints the state each is in. `node scripts/qa/runner-offer.mjs`
mints a live offer on a real `ready_for_pickup` order. Both read
`.qa/runner-credentials.json`, which the seed rewrites on every run (git-ignored). The
delivery OTP on every diaspora order and on the live en-route order is `4417`, and it is
in that file too.

## 2026-09-09 11:50 · Obiora · decision
**Commission is charged on the SUBTOTAL, not the order total.** `runner_confirm_delivery`
credits the vendor `round(subtotal_kobo × (1 − commission_pct/100))`, the rider
`delivery_fee_kobo` + `tip_kobo`. The contract's shorthand says "total − commission", but
the delivery fee is the rider's money and the service fee is the platform's, so a
percentage of either would be charging the vendor for someone else's income — and every
delivered order the seed has ever written uses the subtotal, so the whole reconciling
ledger depends on it. Change one and you must change the other, or `/wallet-recon` lights
up. Custom errands credit no reimbursement for what the rider spent out of pocket
(`custom_errand_details.reimbursement_kobo`), matching the existing ledger; flagged to
main as a product question rather than fixed unilaterally.

## 2026-09-09 12:05 · Obiora · gotcha
**A `204` from a PostgREST PATCH does not mean anything was written.** With the default
`Prefer: return=minimal`, an UPDATE that matched **zero** rows because RLS filtered them
all out still answers `204 No Content` — indistinguishable from a successful write. I
briefly thought a rider could `PATCH /orders?runner_id=eq.<self>` and mark a delivery
done without the pickup code, because the probe printed 204. Re-running it with
`Prefer: return=representation` showed `[]` — 0 rows, `orders` has no runner UPDATE
policy, nothing happened. **When you are testing whether a policy holds, always ask for
the representation and count the rows**; a 403 means the table grant blocked you, a 200
with `[]` means RLS did, and a bare 204 means nothing at all.

## 2026-09-09 12:05 · Obiora · gotcha
**The auto-decline cron eats the two `vendor_pending` demo orders about five minutes
after the seed finishes.** Still true, still by design (`orders.vendor_accept_timeout_minutes`
= 5, cron every minute), and it now shows up as `cancelled_by_vendor` climbing from 12 to
14 in the order mix. The seed re-stamps those two against a fresh clock as its last write,
which buys five minutes and no more. If you are about to review the *vendor* app's
"awaiting your response" state, re-run `node scripts/seed-demo.mjs --reset` first, or set
`orders.auto_decline_enabled` false in admin settings. It does not affect anything on the
runner side.

## 2026-09-09 13:20 · Ifeanyi · gotcha
**A flex row with a fixed-width tail (amount + pill + button) crushes the label
next to it instead of wrapping, even with `flex-wrap`.** Bit both
`BankAccountsCard` and `PayoutsHistory`: `<div className="min-w-0 flex-1">`
for the label plus 2-3 sibling elements with no `w-full` of their own all sit
on one flex line, because `min-w-0` lets the label shrink (and truncate)
indefinitely rather than the row wrapping — `flex-wrap` only kicks a whole
*item* to the next line, and a `min-w-0` item never refuses to fit. At 360px
this turned "UBA •••• 6322" into "UBA ••…". Fix: give the trailing group its
own `w-full sm:w-auto` wrapper so it is forced onto its own line below `sm`
(`BankAccountsCard`'s header) or wraps the whole tail as one flex item
(`PayoutsHistory`'s row). Any row on this app that pairs a truncating label
with more than one fixed-width sibling wants this checked at 360, not assumed
from `flex-wrap` alone.

## 2026-09-09 13:20 · Ifeanyi · gotcha
**Reusing one `.qa/runner-state-N.json` across several back-to-back
`shot.mjs`-style Playwright launches can redirect to `/login` partway
through.** Ran four screenshots in one batch against the same rider; the
first succeeded, the last two came back as `/login?next=%2Fpayouts`. Re-running
`runner-login.mjs` immediately before the shot fixed it every time, and two
shots taken back-to-back right after a fresh login were both fine — so it
reads like the token going stale under real wall-clock time (a slow/backgrounded
batch, or another agent's QA hitting the same shared demo account and rotating
its refresh token), not a fixed number of uses. If a screenshot in a batch
suddenly lands on the login page, re-login and retry rather than assuming the
app broke.

## 2026-09-09 13:20 · Ifeanyi · pattern
**The Naira glyph (₦) renders with a stray diagonal stroke through the N in
both Barlow and Barlow Condensed, in every browser I checked.** Neither face
ships a real ₦ glyph, so the browser substitutes one from a fallback font, and
the substitute it picks reads oddly at these weights — visible on every single
`<Money>` figure in the app (Trips, Wallet, Payouts, all screenshotted). Not
something to fix in `lib/format.ts` or `Money` — `formatNaira` is correct,
this is strictly a font-coverage problem in the two faces §3 specifies. Flagging
for whoever owns the type scale (Chinelo) or main, since it is cosmetic but
present on literally every money screen in the app, not just mine.
## 2026-09-09 14:01 · Ekene · bug
**`<Button size="lg">` silently deletes whatever text colour its `variant` set —
including inside `<ConfirmDrawer>`'s own Cancel button.** `buttonVariants`
(`components/ui/button.tsx`) puts `text-stop`/`text-ink-2`/`text-signal-ink`/even
`text-white` on the `variant` axis and `text-button` (the named font-size
utility for `size: 'lg'`) on the `size` axis, and `cva` concatenates variant
classes before size classes. `cn()`'s `tailwind-merge` doesn't know any of our
custom tokens by name, so it buckets every unrecognised `text-*` class into one
generic conflict group and keeps whichever comes **last in the string** —
which is always the size class, because of the order `cva` emits them in.
Verified directly:

```
node -e "console.log(require('tailwind-merge').twMerge('text-stop text-button'))"
// → "text-button"   (text-stop is gone)
```

I hit this as `<Button variant="destructive-ghost" size="lg">Decline</Button>`
rendering in plain `--ink` (black/white) instead of `--stop` — a decline button
that no longer reads as quiet-but-red, just quiet. **It is not only my bug**:
`ConfirmDrawer`'s built-in Cancel button is `<Button variant="ghost" size="lg"
block>`, so every drawer's "keep it as it is" button in the whole app —
including the one in `/kit`'s own demo — is rendering `--ink` instead of the
intended `--ink-2`. `size="icon-lg"` is unaffected (no `text-*` size class).
`size="default"` is unaffected too (its size class is `text-[15px]`, an
arbitrary value tw-merge recognises as a real size, not a name it has to
guess about).

Worked around it on my side by dropping `size="lg"` (default 48px still clears
the tap-target floor). I did **not** touch `components/ui/button.tsx` or
`confirm-drawer.tsx` — both are Chinelo's. The real fix is one of: teach `cn()`
an `extendTailwindMerge` config that registers `text-button`/`text-value`/
`text-figure`/`text-label`/etc. as a font-size group distinct from colour, or
stop giving `size: 'lg'` a named utility and inline `text-[17px] font-medium
leading-[1.2]` instead (loses nothing, costs nothing, sidesteps tw-merge's
guessing entirely). Either is a one-file change; I'd guess the `cn()` fix is
better since it also protects `text-value`/`text-figure`/`text-status` from
the same trap wherever they end up next to a colour utility.
## 2026-09-09 14:05 · Uche · gotcha
**A shadcn `ToggleGroup` is `w-fit flex-row` and does not wrap — on a narrow viewport it
silently pushes the page wider instead of breaking a line.** `runner-trips-tab.tsx`'s outcome
filter (All/Delivered/Active/Disputed/Cancelled) sat in a `flex flex-wrap` row same as every
other toolbar in this codebase, and looked fine in a screenshot — the five buttons just ran off
the right edge, which reads as "the filter scrolled" until you actually measure
`document.documentElement.scrollWidth` vs `clientWidth` at 390 and 360 and see it is 14px over.
`flex-wrap` on the *parent* only wraps between flex items; `ToggleGroup` is one item, sized to
its content, so it never gets the chance. Fix is the same wrapper the tab strips already use:
`<div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">` around the `ToggleGroup` — setting
`overflow-x-auto` (not `visible`) on a flex child is also what makes the browser drop that
child's implicit `min-width: auto` and let it actually shrink. Screenshots alone will not catch
this; script the two `scrollWidth` measurements at every width you claim to support before
calling a filter row done.

## 2026-09-09 14:05 · Uche · pattern
**`admin_approve_payout` / `admin_mark_payout` are already generic over `payouts.user_id`, so
the runner detail page's Payouts tab reuses `/payouts`' own actions and `MarkPayoutDialog`
verbatim** rather than a parallel runner-specific copy — same RPCs, same
`sendViaProvider`/Paystack path, same audit trail, filtered to one `user_id` via `admin_payouts`
(which already carries `kind: 'runner' | 'vendor' | 'customer'`). The only wrinkle: those actions
only `revalidatePath('/payouts')`, not `/runners/:id`, so the tab calls `router.refresh()` in the
dialogs' `onOpenChange(false)` rather than relying on the server action's own revalidate list.
Anyone building a payee-scoped view of anything that already has its own top-level admin page
should check whether the RPC is generic before writing a second one.

## 2026-09-09 14:05 · Uche · gotcha
**There is no `admin_runner_audit_log` view — unlike `admin_vendor_audit_log`, the Logs tab reads
`runner_audit_log` directly.** The table's own `runner_audit_log_admin_read` RLS policy
(`has_role(auth.uid(), 'admin')`) is sufficient, so `runners/[id]/_lib/queries.ts` embeds
`actor:profiles!runner_audit_log_actor_id_fkey(display_name, phone)` the same way the ratings
queries embed `rater:profiles!ratings_rater_id_fkey`, and infers `actor_role` client-side
(`null` → system, `= runner_id` → the rider, anything else → admin) rather than joining a
resolved role the way the vendor view does. Fine for a read-only tab; if anyone needs this
elsewhere, add the wrapper view instead of copying the inline join a third time.

## 2026-09-09 15:10 · main · resolved (Ekene's tailwind-merge bug)
**Fixed at the root in `lib/utils.ts` rather than worked around per call site.** Ekene's diagnosis was exactly right: tailwind-merge only knows Tailwind's own class names, so all nine of our `@utility text-*` scale names fall into one generic bucket alongside real colour classes, and `cva` emitting variant before size meant the size always won and the colour vanished.

`cn()` now uses `extendTailwindMerge` with those nine names registered as `font-size` members. Verified across seven cases: `text-stop text-button` keeps both, `text-body text-meta` still collapses to the later size, `text-stop text-go` still collapses to the later colour. So variant colours survive at every size, and `ConfirmDrawer`'s Cancel button gets its muted tone back app-wide.

**If you add a named `text-*` utility to `globals.css`, add it to `NAMED_TYPE_SCALE` in `lib/utils.ts` too, or the bug comes straight back** — silently, and only on whichever component pairs that size with a coloured variant.

**The general lesson, worth carrying to the other apps:** any design system that invents named utilities sharing a Tailwind prefix has this problem waiting. `text-*` is the obvious one; `bg-*`, `border-*` and `shadow-*` would behave the same way. The vendor app's Ahịa kit uses arbitrary values rather than named `text-*` utilities, which is why it never hit this.
## 2026-09-09 · Ngozika · bug
**`window.open(signedUrl)` after an `await` gets silently swallowed by Chrome and Safari — confirmed, not theoretical.** The vendor onboarding wizard's "View" button (`getKycFileUrl` then `window.open(res.data, '_blank', 'noopener,noreferrer')`) looks correct and compiles fine, but by the time the signed-URL fetch resolves, the click's user-activation window has closed and the browser drops the popup with no error, console warning, or event — Playwright confirmed a `page` opens to `about:blank` and then stays there forever. The fix on the runner side (`components/onboarding/wizard.tsx`, `onViewFile`): call `window.open('', '_blank')` **synchronously** in the same tick as the click (no `noopener` — that returns `null` and defeats the whole point), keep the handle, then set `tab.opener = null; tab.location.href = signedUrl` once the fetch resolves. Worth checking on the vendor build too — same pattern, same bucket-viewing feature.

## 2026-09-09 · Ngozika · gotcha
**Seeded `runner_kyc_answers.file_path` rows have no matching object in the `runner-kyc` bucket.** `runner_id_document` / `runner_licence` / `runner_vehicle_photo` are seeded with a plausible path (`<runner_id>/<key>/nin.jpg` etc.) and a fake `{name, size, mime}` value, but nothing actually uploads bytes to storage at that path. Clicking "View" on any of these seeded rows correctly shows a graceful toast — `Could not open that file` / `Object not found` — rather than crashing, so the failure path itself is proven, but it's not a real preview. Uploading a fresh file through the wizard (any rider, any file step) puts a real object at the same shape of path and "View" opens it correctly. Not blocking anyone; flagging so nobody spends time thinking "View" is broken when it's the seed's placeholder that has no bytes behind it.
