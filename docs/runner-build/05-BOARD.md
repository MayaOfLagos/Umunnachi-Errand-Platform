# Board — runner build

Statuses: `not started` · `in progress` · `blocked (<why>)` · `review` · `merged (<sha>)`

Only the supervisor edits the merge log. Edit your own row and nothing else.

| Agent | Model | Slice | Status | Branch @ sha |
| ----- | ----- | ----- | ------ | ------------ |
| Obiora  | opus   | Migrations, RPCs, views, RLS, seed, Edge wiring  | merged (e1ec183) | `runner/obiora` @ e623e3f |
| Chinelo | opus   | Ọsọ kit, Tailwind v4, shell, footer nav, PWA     | merged (a178720) | `runner/chinelo` @ 0ccd796 |
| Ekene   | sonnet | Today, offer takeover, active delivery           | in progress | `runner/ekene` |
| Ifeanyi | sonnet | Trips, wallet, payouts                           | merged (79c6d3b) | `runner/ifeanyi` @ fffb90d |
| Ngozika | sonnet | Account, profile, security, preferences, KYC     | in progress | `runner/ngozika` |
| Uche    | sonnet | Admin: runner pages, KYC review, runner payouts  | in progress | `runner/uche` |

## Merge log

| When | Branch @ sha | Into main as | Notes |
| ---- | ------------ | ------------ | ----- |
| 13:05 | runner/chinelo 0ccd796 | a178720 | Ọsọ kit, Tailwind v4, shell, PWA. Bundle finding applied to vendor + admin too (-15.9 kB avg/route, measured). |
| 13:40 | runner/obiora e623e3f | e1ec183 | Schema, RPCs, views, KYC, seed. Vendor KYC re-verified after the `subject` column: vendors 7/7, runners 9/9. |
| 14:20 | runner/ifeanyi fffb90d | 79c6d3b | Trips, wallet, payouts. Supervisor followed up with the Naira `latin-ext` fix and full raise-code coverage (8b9808d). |
