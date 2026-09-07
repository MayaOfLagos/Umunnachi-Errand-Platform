# Board — vendor build. Edit only your own row; "Current step" must name the file and the next action.

| Agent  | Slice                                                                            | Port | Branch        | Status      | Current step | Blockers | Last commit | Updated |
| ------ | -------------------------------------------------------------------------------- | ---- | ------------- | ----------- | ------------ | -------- | ----------- | ------- |
| Obi    | Schema, RPCs, views, edge functions, seed                                        | 3200 | vendor/obi    | not started | —            | —        | —           | —       |
| Amara  | Design system, toolchain (Tailwind v4 + shadcn), app shell, kit, login, QA login | 3201 | vendor/amara  | not started | —            | —        | —           | —       |
| Tobi   | Today dashboard, orders queue + detail, stall control wiring                     | 3202 | vendor/tobi   | not started | —            | —        | —           | —       |
| Nkem   | Onboarding/KYC wizard, store settings, preferences, security, profile, gating UX | 3203 | vendor/nkem   | not started | —            | —        | —           | —       |
| Femi   | Wallet, payouts (bank verification), billing (plans, checkout, invoices)         | 3204 | vendor/femi   | not started | —            | —        | —           | —       |
| Zara   | Menu, inventory, ratings                                                         | 3205 | vendor/zara   | not started | —            | —        | —           | —       |
| Adaeze | Admin: vendor Account/Billing/KYC/Logs tabs, /plans, /kyc, /onboarding-config    | 3103 | vendor/adaeze | not started | —            | —        | —           | —       |

Waves: 1 = Obi + Amara · 2 = Tobi + Nkem · 3 = Femi + Zara + Adaeze (light models may run three).

## Merge log (supervisor)

| When | Branch | Into main as | Notes |
| ---- | ------ | ------------ | ----- |
