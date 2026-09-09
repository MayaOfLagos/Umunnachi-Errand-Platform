# Ekene — Today, the offer takeover, the active delivery

**Model: sonnet.** You own the core loop. This is the reason the app exists: if these three screens are right, the app is right.

Worktree: `C:\Users\DELL\errand_app-wt\ekene` · branch `runner/ekene` · port 3403

Read `01-DESIGN.md` §9 closely — it specifies all three screens. You are blocked on Obiora's batch 1 and Chinelo's kit; while you wait, read the vendor app's `(vendor)/page.tsx` and `orders/` to learn the house patterns.

## What you build

**Today (`/`)** — the online control is the loud element: full width, 64px, at the top. Offline is an outline with "You are offline"; online is solid `--signal` with a pulsing dot and "Waiting for a job…". Calling `runner_set_status` must be optimistic with a rollback on failure — a rider who taps "go online" and sees nothing happen for two seconds will tap it again.

Under it: today's earnings, trips today, rating — full-width cards, one per row on a phone, from `runner_today`. If a delivery is live, the active delivery card replaces everything below the control.

**Offer takeover** — a full-screen drawer that interrupts, driven by `runner_pending_offers`. It cannot be dismissed by tapping outside. A countdown ring drains over the offer's **real** TTL from `expires_at`, not a hardcoded 20. Show pickup stall to dropoff village, the distance, and the fee the rider earns in Barlow Condensed at display size. Decline is a ghost button on its own row; Accept is solid `--signal`, 64px, full width, below it. When the timer hits zero, close the sheet and say it expired — never leave a dead button on screen.

Handle the race honestly: two riders can accept the same job. `runner_respond_to_offer` raises `offer_taken`; show "Another rider got there first" without drama and go back to waiting.

**Active delivery** — the step machine. One card, one action, one step at a time, and the button label is the instruction: `Ride to the stall`, then `I've arrived`, then `Confirm pickup` (code entry), then `Ride to the customer`, then `I've arrived`, then `Confirm delivery` (OTP plus photo). Show where they are going, the customer's name, and a tap-to-call phone link. Never render step 4 while they are on step 2.

Pickup code and delivery OTP are large numeric inputs — `inputMode="numeric"`, 16px minimum, big targets. The delivery photo goes to storage; show the upload state honestly and never lose a rider's confirmation because a photo failed.

**Location pings** — while online and only while the tab is visible, call `runner_ping_location` at most every 20 seconds. Stop entirely when offline or hidden. Riders pay for their data.

## Done means

Every state reachable and screenshotted at 360, 390 and 1440 in both themes: offline, online-waiting, offer live, offer expired, offer taken by someone else, and each delivery step. You have taken a real seeded order all the way to `delivered` and seen the wallet credit and the audit rows. No horizontal scroll, no console errors. Quality gate green. Report at `docs/runner-build/reports/Ekene.md`.
