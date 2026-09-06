# Board — one row per agent, edit only your own row

Re-read this file right before editing. Keep edits inside your row. Status values: `not started` · `setting up` · `building` · `blocked` · `review` · `done`.

| Agent  | Slice                                                                      | Port | Branch       | Status      | Current step | Blockers | Last commit | Updated |
| ------ | -------------------------------------------------------------------------- | ---- | ------------ | ----------- | ------------ | -------- | ----------- | ------- |
| Obi    | Schema & data (migrations, types, seed)                                    | 3100 | agent/obi    | not started | —            | —        | —           | —       |
| Amara  | Foundation kit (shared admin components, actions wrapper, table state)     | 3101 | agent/amara  | not started | —            | —        | —           | —       |
| Okoro  | Orders & dispatch (/orders, /orders/[id], /orders-all, /dispatch)          | 3102 | agent/okoro  | not started | —            | —        | —           | —       |
| Adaeze | Commerce (/vendors, /vendors/[id], /menu, /categories)                     | 3103 | agent/adaeze | not started | —            | —        | —           | —       |
| Emeka  | Fulfillment & people (/runners, /runners/[id], /customers, /roles)         | 3104 | agent/emeka  | not started | —            | —        | —           | —       |
| Ngozi  | Money (/payments, /payouts, /refunds, /wallet-recon)                       | 3105 | agent/ngozi  | not started | —            | —        | —           | —       |
| Chidi  | Growth & platform (/referrals, /notifications, /audit-log, /announcements) | 3106 | agent/chidi  | not started | —            | —        | —           | —       |
| Ifeoma | Settings (/settings, /feature-flags)                                       | 3107 | agent/ifeoma | not started | —            | —        | —           | —       |

## Merge log (supervisor)

| When | Branch | Into main as | Notes |
| ---- | ------ | ------------ | ----- |
