/**
 * Locked-state copy for the gate reasons (`onboarding`, `plan`, `lapsed`, `admin`, and the
 * app-only `unavailable`).
 *
 * The single source of truth already lives in `@/lib/entitlements` (`lockCopy` /
 * `lockReason`) — `Gate` and `LockedState` (`src/components/ahia/gate.tsx`, frozen)
 * read it directly, and it already covers all four reasons with the copy this file
 * was going to hold. Duplicating it here would just create a second copy that can
 * drift out of sync with what the gate actually renders, which is the opposite of
 * "consistent everywhere" — see `08-FINDINGS.md` (Nkem, 2026-09-08) for the note.
 *
 * This module exists so onboarding code has one place to import the vocabulary from
 * (matching the shape the task named) without forking it: it re-exports the real
 * thing. Import `lockCopy` / `lockReason` from here anywhere under
 * `src/app/(vendor)/{onboarding,settings,preferences,security,profile}` and
 * `src/components/onboarding` instead of reaching into `@/lib/entitlements` directly.
 */
export {
  lockCopy,
  lockReason,
  FEATURE_LABELS,
  type Entitlements,
  type FeatureKey,
  type LockReason,
} from '@/lib/entitlements';
