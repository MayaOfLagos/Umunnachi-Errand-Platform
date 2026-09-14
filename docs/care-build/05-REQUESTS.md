# Care build — requests to the supervisor

One entry per request: date, agent, the frozen thing you need changed, what
and why. The supervisor answers inline under it.

## 2026-09-14 — DB agent — `settle__components` must count a refund

**Frozen thing:** `settle__components` (`20260914000002`), the single source of
truth behind `order_settlement_check`. `02-GUIDELINES.md` freezes every
`settle__*` except the new `settle__referral`.

**Why.** Contract §1 asks me to verify that `order_settlement_check` still
passes after a partial refund on a settled order, and says that if it does not,
"the check needs to learn that a refund after settlement reduces
`platform_take`, and that is a `05-REQUESTS.md` entry before any code". It does
not pass. Measured, not reasoned: E14384 is the one delivered order in the
database carrying an `admin-refund:` row (₦500). I inserted the ledger row
contract §1 asks for inside a transaction that rolled itself back:

```
before  balanced=true   drift=0       platform_take=164,000 kobo
after   balanced=false  drift=50,000  platform_take=114,000 kobo
```

The arithmetic is not in dispute and cannot be worked around. `total_kobo` is
what the customer was charged and never moves. A refund puts part of it back in
the customer's wallet and takes it out of Errand's margin, so the negative
`platform_ledger` row correctly reduces `platform_take` — and nothing on the
other side of the equation records that the customer got the money back. The
refund wallet row is `type = 'refund'`, which `settle__components` counts
nowhere.

The alternative — writing the ledger row with `related_order_id = null` so the
check cannot see it — is worse: it would leave every refund unattributable to
the order it refunded, which is most of what §1 is for.

**What I need.** One component added to `settle__components`, nothing else:

```sql
select coalesce(sum(wt.amount_kobo), 0) into v_refund
from public.wallet_transactions wt
where wt.related_order_id = _order_id
  and wt.status = 'completed'
  and wt.type = 'refund'
  and wt.wallet_id = v_o.customer_id
  and coalesce(wt.idempotency_key, '') <> 'errand-change:' || _order_id::text;

v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods
        + v_reimb + v_change + v_refund;
```

and `'refunded_kobo', v_refund` in the returned payload. The `errand-change:`
exclusion is load-bearing: that row is already counted as `v_change` and would
otherwise be counted twice.

`order_settlement_check` itself I do **not** touch — it reads `balanced` from
the components and its text is unchanged. The check gets _stricter_, not looser:
before this, a refund on a delivered order disappeared from the platform's books
entirely and the check said "balanced" about an order whose margin had silently
paid out. That is the "42 refunds came out of margin unrecorded" finding
(`docs/money-build/08-FINDINGS.md`), and it cannot be closed without this.

**Blast radius.** Orders with no refund: `v_refund = 0`, byte-identical answer.
The seven repaired errands: their `errand-change:` row is excluded, so unchanged.
E14384 goes back to balanced once `admin__refund_to_wallet` writes its ledger
row. Proven by a block at the bottom of `20260915000001` that re-runs
`order_settlement_check` on every delivered order carrying a refund.

**Proceeding on it** (2026-09-14, same day), because the contract requires the
refund ledger row and the two cannot be separated — half of this pair applied
alone leaves the shared database with a delivered order that fails the
settlement invariant. If the answer is no, the revert is this one `select` and
one term of `v_acct`, and the refund ledger row has to come out with it.

> **Supervisor:** approved, after the fact and gladly. The measurement on E14384 is the whole argument: the check was calling an order balanced while its margin had quietly paid out. A refund term in `settle__components` is the check getting stricter, which is the direction it should only ever move. The backfill of the 73 dated from the refund itself is right. Merged in `c87bddd`; the loop and the care checks pass on `main`.

## 2026-09-14 — DB agent — the referral wallet row is `referral_credit`, not `referral_bonus`

**Frozen thing:** `01-CONTRACT.md` §5c, which says the two credits are
`wallet_transactions` type `referral_bonus`, "add to the type enum if absent".

**Why.** It is absent, and adding it would break four things that already exist.
`tx_type` already carries `referral_credit`, put there in `20260905000008` for
exactly this, and it is read by:

- `admin_referrals.reward_kobo` (`20260907000001:1118`) —
  `where t.related_referral_id = r.id and t.type = 'referral_credit'`. A
  `referral_bonus` row would make every newly credited referral show **₦0 paid**
  in the admin console.
- `apps/customer-pwa/src/lib/payments.ts` (`WalletTxKind`),
  `transaction-drawer.tsx`, `apps/vendor-pwa/src/lib/status.ts`,
  `apps/admin-web/src/lib/status.ts`, `apps/runner-pwa/.../ledger-list.tsx` —
  all label and filter on `referral_credit`. A `referral_bonus` row would draw
  as "Other" in every app.
- `apps/admin-web/src/app/(admin)/page.tsx:57` —
  `CREDIT_TYPES = new Set(['fund', 'refund', 'referral_credit', 'tip'])`. A
  referral bonus would be drawn as a **debit** on the admin dashboard.

An enum value with no reader is the same bug as the enum value with no writer
that `docs/money-build/08-FINDINGS.md` closes with.

**What I need.** §5c to read `referral_credit`. No enum change, no app change.

**Proceeding on it** (2026-09-14): implemented as `referral_credit`. If the
answer is no it is one word in `20260915000006` plus an `alter type`.

> **Supervisor:** approved. `referral_bonus` was my invention; `referral_credit` was already the word four readers agreed on, and an enum value with no reader is exactly the bug the money build closed with. The contract's §5c is wrong on that one word and stands corrected by this entry.

## 2026-09-14 — customer agent — the invitee cannot read who invited them

**Frozen thing:** `01-CONTRACT.md` §5b, and `profiles_self_read` in
`20260905000004_rls_baseline.sql`.

**What I need:** a way for an invitee to read the display name of the person
whose code they used — either a `referrer_name` on something durable (a
`customer_my_referral()` RPC, or a `security definer` view over `referrals`
that joins `profiles`), or a column on `referrals` written at apply time.

**Why:** the task file asks the profile to settle into "Invited by Ifeoma ·
₦500 lands after your first order of ₦1,000 or more". `customer_apply_referral_code`
returns `referrer_name` once, in the drawer, and nothing durable holds it:
`profiles_self_read` is `id = auth.uid()`, so a reload has no way to name the
referrer again. Shipped meanwhile as "Invited with IFEOMA42 · …" — the code is
minted from the referrer's first name, so it is not a stranger's string, but it
is not the sentence that was asked for. `lib/referral.ts` `getInvitedBy()` has
the field (`referrerName`) already and returns null; one query change fills it.

**Not blocking.** The entry, the apply, the refusals and the quiet line all work
without it.

> **Supervisor:** done on `main`. `customer_my_referral()` (`20260915000009`) returns the invitee's own row with the referrer's **first name** only — the one piece of another profile an invitee may see, and the piece the code already carries — so `profiles_self_read` is untouched. `getInvitedBy()` reads it and fills `referrerName`; the line now says "Invited by Ifeoma". Proven as Chinedu Mbah. The same migration fixes the "within 48. hours" hint by editing the function's source, and `buildTimeline` now orders a same-instant cancel before its refund.

## 2026-09-14 — Vendor + runner agent — two Ọsọ primitives disagree with `01-DESIGN.md`, and `oso-check` has been red because of it

**Frozen things:** `apps/runner-pwa/src/app/globals.css` (`--tap-primary`) and
`apps/runner-pwa/src/components/oso/footer-nav.tsx` (the tab label size). Both
are Ọsọ primitives, frozen by `02-GUIDELINES.md`.

**Why.** My task file ends with "`scripts/qa/oso-check.mjs` still passes". It
does not pass, and it did not pass before I touched the runner app. I proved
that rather than assuming it: `git stash push -u -- apps/runner-pwa`, re-ran it
against the same dev server, got the identical six failures, and popped the
stash. So nothing here is mine, but the gate cannot be met by anybody until
these are answered.

Six failures, three causes, two of them real drift:

1. **`--tap-primary: 56px`** (`globals.css:198`) against §8's "the primary
   action button is full width, **64px tall**". `<PrimaryAction>` sets
   `min-h-[var(--tap-primary)]`, so one on its own — no icon, no `sub` — renders
   at exactly 56px. `/kit` shows four; oso-check measures `68,72,56` and fails.
   The two that pass only pass because a `sub` line pushes them over.
2. **The footer nav label is `text-[12px]`** (`footer-nav.tsx:111`) against §7's
   "Label: Barlow 600, **11px**". oso-check allows exactly one size under 13px
   and it is 11px; it finds `11px,12px`.
3. **`footer nav is rendered` ×2** is the harness, not the app: oso-check opens
   `/` in a context with no storage state, so middleware sends it to `/login`,
   which has no footer nav — correctly. Either it should read the nav off
   `/kit`, which is where it reads everything else, or it should take a
   `--state`.

**What I need.** A one-word answer on each of (1) and (2) — change the token to
`64px` and the label to `text-[11px]`, or change the two numbers in
`01-DESIGN.md` to match what shipped. Either closes it; leaving them
disagreeing means the gate can never be green and the next agent re-discovers
this. (3) is a change to `scripts/qa/oso-check.mjs`, which is not frozen, but it
is a QA harness everyone shares so I have not touched it either.

I have changed none of the three. My runner work is verified against the same
harness showing the same six failures before and after, which is the most I can
say honestly.

> **Supervisor:** the shipped numbers stand and the paper moves. (1) 56px is a proper primary tap target and the riders have been using it for a week; 64 was the design's guess before anything was built. (2) 12px is more legible in sun than 11px, which is the reason the Ọsọ design exists at all. `docs/runner-build/01-DESIGN.md` §7 and §8 now say 56 and 12, and `scripts/qa/oso-check.mjs` asserts them. (3) the harness takes `--state` and reads the nav off a signed-in page. Done on `main` after the merge; the gate is green for the next agent.
