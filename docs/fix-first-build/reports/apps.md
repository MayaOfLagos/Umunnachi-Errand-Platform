# Fix-first build — Apps report

Branch `fix/apps`, worktree `C:\Users\DELL\errand_app-wt\fix-apps`. Started from `main` at `392b41c`;
`main` was merged in twice (fast-forward to `b479606`, then to `6b0e86f` after Lifecycle merged), so the
branch sits on top of both Money and Lifecycle. Items F8, F13, F14, F15. All four shipped. No migration
written, no request filed. Written 2026-09-16.

## Commits

| Commit    | Subject                                                                                |
| --------- | -------------------------------------------------------------------------------------- |
| `3f6e7df` | F13 + F14: the vendor's signed URL is for its own files; the upload is shown back      |
| `6a6f49e` | F15 (vendor): every support contact reads the support.\* settings; no literal anywhere |
| `a90e782` | F15 (runner): the rejected banner and the bank drawer read the support.\* settings     |
| `c09096b` | F8: no permissive entitlements in production; orders carve-out; one retry              |
| `8c710be` | F13 proven in a signed-in session; F15 layout fixes from the screenshots               |
| `e748e7f` | F14 proven: the uploaded image inline, the PDF in a tab opened inside the tap          |
| `f429f94` | F15 (vendor) proven in the browser: live channels, a missing channel, no channel       |
| `069b607` | F15 (runner) proven in the browser: the rejected banner and the bank drawer            |
| `1baceda` | fix-first findings from Apps                                                           |

## F13 — the vendor's signed URL is for its own files only

`apps/vendor-pwa/src/app/(vendor)/onboarding/_lib/actions.ts`: `getKycFileUrl` throws
`ActionError('That file does not belong to your stall.', 'forbidden')` unless the path starts with
`${ctx.vendorId}/`, and also refuses any `..` segment. The zod shape stays permissive (`min(1).max(300)`),
so the real `<vendorId>/<key>/<timestamp>-<name>` path passes. Storage RLS (`vendor_owns_folder`) already
refused a cross-vendor read; this is the second lock, on the side the untrusted input arrives.

**Proof** (`scripts/qa/fix-first-apps-vendor.mjs --only f13`, Chromium, signed in as Uche Suya Spot's
owner, dev server on 3054). The wizard's own preview request for her file was rewritten in flight by
`page.route`, so the real server action ran with a tampered path:

| Path sent                                                         | Action reply                                                                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `9020b0c7-.../owner_id_document/nin.jpg` (Ikenna Gas & Household) | `{"ok":false,"error":"That file does not belong to your stall.","code":"forbidden"}`                           |
| `50b73b8a-.../../9020b0c7-.../owner_id_document/nin.jpg`          | `{"ok":false,"error":"That file does not belong to your stall.","code":"forbidden"}`                           |
| `50b73b8a-.../owner_id_document/nin.jpg` (her own, untampered)    | `{"ok":false,"error":"Object not found","code":"unknown"}`: the guard passes; the seeded object does not exist |

Dev server log: `[vendorAction] kyc.file_url failed: forbidden — That file does not belong to your stall.`
Screenshot `reports/apps/vendor-f13-refused-360.png` (the step's quiet failed line).

## F14 — the vendor sees the document she just uploaded

- `components/onboarding/kyc-file-preview.tsx` (new): `KycImagePreview` fetches the signed URL in the
  browser after render and draws a plain `<img>` (never `next/image`, whose optimiser would fetch and
  cache the private file server-side), with a skeleton while loading and a quiet line on failure.
  `openKycFileInTab` is the admin's synchronous-tab pattern: `window.open('')` inside the tap,
  `opener = null`, then `location.href` once the action resolves.
- `kyc-field.tsx`: images draw the preview (keyed by path, so Replace starts over); a PDF keeps the View
  button, which now uses `openKycFileInTab`. `types.ts`: `kycFileKind(mime, path)`.
- `wizard.tsx`: the old `await` then `window.open` (blocked as a popup) is gone.
- `raise-translation.ts`: `invalid_file_path` reads "That file did not upload properly. Try again." (the
  runner app's sentence).
- `onboarding/page.tsx`: `export const dynamic = 'force-dynamic'`. The page never carries a signed URL;
  the action is a POST nothing caches; the service worker ignores cross-origin requests. TTL (300 s) and
  the private bucket unchanged.

**Proof** (`--only f14`, as Uche Suya Spot's owner): a generated JPEG ("SAMPLE IDENTITY SLIP, QA test
upload") uploaded on the owner ID step is drawn inline from
`/storage/v1/object/sign/vendor-kyc/50b73b8a-.../owner_id_document/...-sample-id.jpg` (900x560 loaded),
not through `/_next/image`. A generated PDF on the shop photo step draws no image and gets View; tapping
it opened a tab whose first URL was `about:blank`, whose `window.opener` was `null`, and which then made a
navigation request to `/storage/v1/object/sign/vendor-kyc/50b73b8a-.../shop_photo/...-sample-shop.pdf`.
Headless Chromium hands a PDF to the download manager, so the tab itself cannot be screenshotted; the
request is the evidence. KYC status stayed `changes_requested`. Screenshots:
`vendor-kyc-image-preview-360.png`, `vendor-kyc-image-preview-1280.png`, `vendor-kyc-pdf-row-1280.png`.

## F15 — no placeholder support numbers

Both apps: `lib/settings.ts` gains `getSupportLinks(whatsappMessage)` (built on the existing cached
`getSupportContact`), `lib/support.ts` (new, client-safe) holds the `SupportLinks` type, and
`SupportChannels` (vendor `components/ahia/`, runner `components/oso/`) draws "WhatsApp support or call
+234 801 234 5678", leaving out any null channel and rendering nothing when both are null. Each link stays
on one line. No literal number, email or fallback anywhere.

| File (vendor unless marked)                                                                             | Was                                           | Now                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/login/login-form.tsx` (+ `page.tsx` reads settings)                                                | `tel:+2348000000000`, "0800 000 0000"         | "Need a stall on Errand? WhatsApp support or call ..."; line not drawn with no channel                                                                    |
| `app/unauthorized/page.tsx`                                                                             | `mailto:support@errand.ng?subject=...`        | WhatsApp support and Call support buttons (each hidden when unset), Sign out; stacked                                                                     |
| `lib/entitlements.ts`                                                                                   | `href: 'mailto:support@errand.ng'`            | `lockCopy(reason, feature, support)` stays pure; `admin` action is WhatsApp, else Call, else none; `lockTitle` split out for the three title-only callers |
| `components/ahia/gate.tsx`, `vendor-provider.tsx`, `(vendor)/layout.tsx`, `kit/layout.tsx`              | (none)                                        | the shell carries `support`; `LockedState` reads it; `/kit` passes `NO_SUPPORT_LINKS`                                                                     |
| `components/onboarding/state-screens.tsx` `RejectedBanner`                                              | `mailto:support@errand.ng`                    | the channels (support-contact lines only)                                                                                                                 |
| `app/(vendor)/billing/return/page.tsx`                                                                  | "Email support@errand.ng with your reference" | channels "with your reference: X"; with none, "Keep this reference for Errand support"                                                                    |
| `app/(vendor)/billing/_components/plan-cards.tsx` (+ `billing/page.tsx`)                                | inline mailto, and a toast naming the address | channels; with none, "cannot be bought in the app"; the toast names no address                                                                            |
| `app/(vendor)/payouts/_components/add-bank-dialog.tsx` (+ `bank-accounts-card.tsx`, `payouts/page.tsx`) | mailto                                        | channels; with none, "Errand support can add it for you in the meantime"                                                                                  |
| runner `components/onboarding/state-screens.tsx` `RejectedBanner` (+ `onboarding/page.tsx`)             | `tel:+2348000000000`                          | the channels                                                                                                                                              |
| runner `payouts/_components/add-bank-drawer.tsx` (+ `bank-accounts-card.tsx`, `payouts/page.tsx`)       | mailto                                        | the channels                                                                                                                                              |

WhatsApp messages are typed in English only (for example "Hello Errand, please register my stall. "); no
Igbo added, none removed.

**Grep** (run last): `grep -rn -E "0800 000 0000|2348000000000|mailto:|support@errand"
apps/vendor-pwa/src apps/runner-pwa/src` returns nothing (exit 1). The same kind of sweep over the whole of
`apps/vendor-pwa` and `apps/runner-pwa` (`.ts .tsx .js .mjs .json .md`, outside `node_modules` and
`.next`) also returns nothing.

**Live channels** (`fix-first-apps-vendor.mjs --only login,unauthorized`): `/login` reads "Need a stall on
Errand? WhatsApp support or call +234 801 234 5678." with hrefs
`https://wa.me/2348012345678?text=Hello%20Errand%2C%20I%20would%20like%20a%20stall%20on%20Errand.%20` and
`tel:+2348012345678`; `/unauthorized` draws WhatsApp support
(`...text=Hello%20Errand%2C%20please%20register%20my%20stall.%20`), Call support (`tel:+2348012345678`),
Sign out. No `mailto:` or placeholder in either page at 360 or 1280.

**A missing channel, by stubbing the reader:** `getSupportContact` in
`apps/vendor-pwa/src/lib/settings.ts` was edited locally (never committed) to return `whatsapp: null`,
screenshotted, then `phone: null, whatsapp: null`, screenshotted, and restored with `git checkout`. Phone
only: `/login` reads "Need a stall on Errand? Call +234 801 234 5678." (one `tel:` link); `/unauthorized`
draws Call support (now the primary button) and Sign out. No channel: `/login` draws no line;
`/unauthorized` draws Sign out alone. `/kit`'s admin-locked `LockedState` (the kit passes
`NO_SUPPORT_LINKS`) draws title and description and no button.

**Branches not reachable on live data**, rendered with temporary local stubs and restored with
`git checkout` (`grep -rn "TEMPORARY STUB" apps/vendor-pwa/src apps/runner-pwa/src` empty afterwards):
vendor and runner `RejectedBanner` (no stall or rider is `rejected`; drawn in place of the
changes-requested banner for Uche Suya Spot and rider Uchenna Nnaji), the vendor plan cards, the vendor
add-bank dialog and the runner add-bank drawer with no payments provider (Paystack test keys are set, so
those branches never render), and the vendor Paystack return page's not-configured branch. Each drew the
channels with its typed message and no `mailto:`.

**Merge note.** `apps/vendor-pwa/src/components/onboarding/state-screens.tsx` is Lifecycle's F2 file.
Lifecycle merged before this branch finished and `main` was merged in, so the branch already contains F2
and nothing is left to conflict; my change there is the `RejectedBanner` support-contact lines and two
imports only.

**For the supervisor, not a fix (contract note):** the live `support.phone` and `support.whatsapp` are
both `+2348012345678` (read from `admin_settings` on 2026-09-16), which looks like a placeholder. Every
screen above now prints exactly that number, because it is what ops set. Changing it is ops' call; please
raise it with the owner.

## F8 — no permissive entitlements in production

`apps/vendor-pwa/src/lib/entitlements.ts` (still a pure module, no runtime import):

- `lockedEntitlements(vendorId)`: every feature `false` with reason `unavailable`, except
  `features.orders = true`, with the comment that `orders` is gated in the database by F7 and that
  guessing "locked" would hide the queue and let the auto-decline refund paid orders during a deploy.
  `onboarding_complete` is `true` so an approved stall is not told to finish onboarding during a blip.
- `LockReason` gains the app-only `unavailable`; `lockTitle`/`lockCopy` say "Menu could not load" and
  "Errand could not check what your stall can use just now. Reload the page in a minute; nothing on your
  stall has changed." with no action, instead of a false "not in your plan" or "unlocks after onboarding".
  `raise-translation.ts` still accepts only the four database reasons.
- `parseEntitlements` returns `null` for a non-object payload (null, string, array); it used to return
  the permissive set.
- `resolveEntitlements(vendorId, read, opts)`: one retry after 300 ms when the read is a missing-relation
  error (`isMissingRelation`: 42P01, 42883, PGRST202, PGRST205) or a non-object payload; still
  unresolved, production logs at error level with the vendor id and the code and returns
  `lockedEntitlements`, development warns and returns `permissiveEntitlements`; any other error is thrown
  as before.
- `lib/vendor.ts` `getEntitlementsFor` calls it with `production: process.env.NODE_ENV === 'production'`.
  `/kit` keeps `permissiveEntitlements`.

**Proof:** `node scripts/qa/f8-entitlements.mjs`, ALL CHECKS PASSED.

- Part A (the real `entitlements.ts`, transpiled with the repo's TypeScript and driven with a fake
  reader, 22 checks): PGRST202 twice in production gives orders true and the other ten false with
  `unavailable`, two reads 305 ms apart, one error log `[entitlements] vendor_entitlements unresolved for
vendor 0c795965-6b66-4e41-bde3-c628c13af9e4 (code PGRST202) after one retry; every feature locked
except orders.`, no warning; the same in development is permissive with a warning; a null payload twice
  in production is locked with `null_payload` in the log; PGRST205 then a real payload returns the payload
  with nothing logged; 42501 is thrown after one read; `lockCopy('unavailable','menu')` has no action.
- Part B (the plan's assertion, PostgREST with the owner's JWT; Nkwo Farm Produce, KYC `not_started`,
  stall `pending_review`): `vendor_entitlements` HTTP 200, `features.menu === false` (onboarding),
  `features.payouts === false` (onboarding); `vendor_respond_to_order('accept')` on a fixture order HTTP
  400 `feature_locked`, details `onboarding`, hint `orders`; order still `vendor_pending`, `order_events`
  0 to 0. Nkwo has no orders, so the script inserted fixture order E14719 through the service role
  (`placed_at = now()`) and deleted it in a `finally` (HTTP 200, gone).

Not screenshotted: the `unavailable` locked state renders only in a production build while the RPC is
unreadable; part A proves its content.

## Gates (on the branch, after the last code commit)

| Gate                                                                         | Result                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `pnpm --filter vendor-pwa typecheck`                                         | clean (`tsc --noEmit`, exit 0)                              |
| `pnpm --filter runner-pwa typecheck`                                         | clean (`tsc --noEmit`, exit 0)                              |
| `node scripts/qa/prepush-migration-guard.mjs`                                | "safe to push", 75 applied, all present on `main`, 75 local |
| `npx supabase db query --linked -f scripts/qa/settlement-still-balances.sql` | checked 367, failed 0, first_failure (none)                 |
| `node scripts/qa/loop-end-to-end.mjs`                                        | ALL CHECKS PASSED, order E14720                             |
| `node scripts/qa/care-check.mjs`                                             | ALL CHECKS PASSED — care build                              |
| `node scripts/qa/f8-entitlements.mjs`                                        | ALL CHECKS PASSED (part A and part B)                       |
| `node scripts/qa/fix-first-apps-vendor.mjs` (every step)                     | ALL CHECKS PASSED                                           |
| `node scripts/qa/fix-first-apps-runner.mjs`                                  | ALL CHECKS PASSED                                           |

## Screenshots — `docs/fix-first-build/reports/apps/`

Vendor: `vendor-login-{360,1280}`, `vendor-login-phone-only-{360,1280}`,
`vendor-login-no-channel-{360,1280}`, `vendor-unauthorized-{360,1280}`,
`vendor-unauthorized-phone-only-{360,1280}`, `vendor-unauthorized-no-channel-{360,1280}`,
`vendor-kit-admin-lock-no-channel-{360,1280}`, `vendor-kyc-image-preview-{360,1280}`,
`vendor-kyc-pdf-row-1280`, `vendor-f13-refused-360`, `vendor-rejected-banner-{360,1280}`,
`vendor-billing-plan-not-configured-{360,1280}`, `vendor-billing-return-not-configured-{360,1280}`,
`vendor-add-bank-not-configured-{360,1280}`. Runner: `runner-rejected-banner-{360,1280}`,
`runner-add-bank-not-configured-{360,1280}`.

## Left on the shared database by proofs

- Uche Suya Spot: six `kyc.answer_saved` rows in `vendor_audit_log` from two F14 runs (three saves each:
  two uploads and one re-save from switching steps; the first run stopped at the PDF tab check after its
  uploads). Both answers were PATCHed back to their original `value`, `file_path` and `updated_at` after
  each run, and the uploaded objects deleted (2 per run; both folders now list empty).
- Order ref E14719 consumed by the F8 fixture (row deleted).
- The orders `loop-end-to-end.mjs` (E14720) and `care-check.mjs` create on every run.

## Findings written (`04-FINDINGS.md`, under Apps)

1. The runner's `getKycFileUrl` has the F13 hole (no own-folder check; RLS still refuses).
2. The vendor KYC wizard re-saves the step it leaves on every step change, with an audit row each time.
3. Seeded KYC file answers (Uche Suya Spot, Ikenna Gas & Household) point at objects that do not exist.
4. The runner account page's suspended notice says "Call support" with no number.
5. admin-web's sidebar links `mailto:ops@errand.ng` and `mailto:feedback@errand.ng`.

Lifecycle's finding "`RejectedBanner` still links `mailto:`" is answered inline as done in F15.

## Not done

Nothing in F8, F13, F14 or F15 is left undone. Two things were proven another way and say so above: the
PDF tab's content (headless Chromium downloads PDFs; its navigation request is the proof) and the F8
locked screen (production-only; proven by part A).
