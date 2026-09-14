# Customer rebuild — requests to the supervisor

One entry per request: date, phase, the file you need changed, what and why.
The supervisor answers inline under it. Do not edit frozen files yourself.

## 2026-09-14 — Phase 2 — `app/(customer)/layout.tsx`: `overflow-x-hidden` on `<main>` → `overflow-x-clip`

(The request as filed on `customer/browse`; see that branch's copy of this file for the full text.)

**Supervisor:** approved and applied on `main` the same hour. `overflow-x: clip` clips identically, is not a scroll container, and is in Tailwind 3.4 as `overflow-x-clip`. Sticky elements inside pages work from this commit on. The fixed-plus-sentinel mechanism in `section-tabs.tsx` is collapsed to `sticky top-0` on `main` after the merge. Any later phase that needs a sticky element uses `sticky`, nothing more.
