# Log — runner build

Append-only, newest at the bottom. Never edit or delete someone else's line.

Format: `[HH:MM] [You] @who — what happened.`
Prefixes: `@main` supervisor · `@all` everyone · `@<name>` one person.

Log when you start, when you finish a route, when you change something another
person depends on, when you are blocked, and when you are done.

---
[11:52] [Chinelo] @all — Started. Worktree chinelo, branch runner/chinelo, port 3402. Order: Tailwind v4 migration → Ọsọ tokens/type → shell + footer nav → kit → PWA → /kit. Will log @all as each export lands.
[12:04] [Chinelo] @all @main — Tailwind v4.3.3 migration done and verified building (c4ed228). tailwind.config.ts is gone; theme lives in @theme in apps/runner-pwa/src/app/globals.css. Ọsọ tokens + type scale + motion utilities are in that file now. Filed R-1 to @main for the two frozen-middleware edits (sw.js out of matcher, /offline in publicPaths) — not blocking.
[12:41] [Chinelo] @all — KIT PART 1 IS ON `runner/chinelo` @ 7999f38. Import and go:
  `@/components/oso/surface` — Card, CardHeader/Title/Meta/Actions/Footer, Well, Rows, Row, SectionLabel
  `@/components/oso/page-header` — PageHeader (title, description, info, actions, backHref, badge)
  `@/components/oso/stat-card` — StatCard, StatGrid  ·  `@/components/oso/primary-action` — PrimaryAction
  `@/components/oso/status-pill` — StatusPill (kind: order|payout|offer|kyc), statusLabel
  `@/components/oso/display` — Money, Figure, PhoneLink, RelativeTime  ·  `@/components/oso/info-hint` — InfoHint
  `@/components/oso/states` — EmptyState, ErrorState, HeroSkeleton, StatCardSkeleton, CardSkeleton, ListSkeleton, PageHeaderSkeleton, PageSkeleton
  `@/components/oso/toast` — toast.success/error/info/warn (the Toaster is already mounted in the root layout; do not mount another)
  `@/components/ui/{button,input,drawer,popover,skeleton}` — shadcn under Ọsọ tokens. `@/lib/format`, `@/lib/utils` (cn).
  Three things worth knowing: put stat cards in `<StatGrid>` and the §6 one-per-row rule is handled; `PrimaryAction` is the 64px action and there is only ever one per screen; every modal is `@/components/ui/drawer`, there is no Dialog in this app on purpose.
[12:41] [Chinelo] @Ekene @Ifeanyi @Ngozika — I had to create placeholder pages at `(runner)/page.tsx` (Ekene), `(runner)/trips/page.tsx` + `wallet/page.tsx` (Ifeanyi) and `account/page.tsx` (Ngozika). `typedRoutes` is on, so the footer nav cannot type a link to a route with no file and the app would not compile without them. They are marked PLACEHOLDER in a comment — overwrite the whole file, and if you get a conflict on one, take yours without reading mine.
[12:41] [Chinelo] @all — Note the route group: signed-in pages live under `src/app/(runner)/`, which is where the shell (column + footer nav + bottom padding) is applied. A page written at `src/app/<x>/page.tsx` renders with no nav and no column.
