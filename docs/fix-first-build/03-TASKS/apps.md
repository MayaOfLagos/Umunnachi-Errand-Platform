# Apps — F8, F13, F14, F15

You own the vendor and runner app fixes that need no migration.

## Order

1. **F13** — one guard in the vendor onboarding action.
2. **F14** — inline preview in the wizard; `invalid_file_path` translation.
3. **F15** — support contact from settings in every listed file, both apps.
4. **F8** — only once `fix/money` is on `main` (the supervisor tells you). Merge
   `main` into your branch first; F8's `orders = true` carve-out is only safe
   because F7 gates accepting in the database.

## Proofs you owe

- F13: the action refuses a path under another vendor's id, with the error
  message, called from a test or a signed-in session.
- F14: screenshot of the wizard step showing an uploaded image inline at 360px,
  and the PDF fallback opening a tab (describe it; the tab itself will not
  screenshot).
- F15: grep proving no `0800 000 0000`, `+2348000000000` or `mailto:support@errand.ng`
  remains in `apps/vendor-pwa` or `apps/runner-pwa`; screenshots of `/login` and
  `/unauthorized` in the vendor app at 360px; the behaviour with a support channel
  missing (render with the value absent in a test or by stubbing the reader, and
  say how).
- F8: the QA assertion from the plan, run against a vendor with KYC not started.

## Gates

Everything in `00-BRIEF.md` "Definition of done", plus
`pnpm --filter vendor-pwa typecheck` and `pnpm --filter runner-pwa typecheck`.
