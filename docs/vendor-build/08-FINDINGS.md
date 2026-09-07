# Findings — vendor build — append only, read before every page

One entry per finding. Format:

    ## <YYYY-MM-DD HH:MM> · <Agent> · <kind: bug | gotcha | pattern | decision | security>
    <What, where, how to avoid or reuse. File paths and function names.>

Carried over from the admin build (still true):

- **gotcha** `admin_wallet_ledger.amount_kobo` is an unsigned magnitude; `signed_kobo` carries direction. Never colour or sum `amount_kobo`. (Emeka)
- **gotcha** A `server-only` module imported as a _value_ from a client component 500s every page in dev. Keep client-safe constants in `_lib/constants.ts`. (Ngozi)
- **gotcha** Base UI popups (combobox) inside a modal Radix dialog need `pointer-events-auto` on the positioner; fixed in admin's `ui/combobox.tsx` — copy the fix into the vendor kit. (Ngozi)
- **pattern** Screenshots taken < 5s after a dev-mode route's first load can catch skeletons or mid-animation charts; re-shoot before calling something broken. (supervisor)
- **pattern** In-app navigation via a row click shows the _old_ page until the new route compiles; for detail-page captures navigate by URL. (supervisor)
- **decision** Every mutation is an RPC that audits itself; server actions never write tables directly. (contract)

---
