# Owner-answers build — addendum

The owner finished the decision list on 2026-09-19: **45 of the 53 rows**. The
first 27 produced `01-CONTRACT.md`. These are the items the last eighteen add.
They are **not** wave A's — the two running agents keep the contract they were
launched with. These belong to wave B (Apps) and to a light settings pass the
supervisor runs beside it.

Everything here has today's behaviour as its default. Nothing changes for a
customer, stall or rider until an admin changes a setting.

---

## E1 — English only, and the Igbo copy comes out (F46) — **DONE 2026-09-19**

Done by the supervisor on `main`, not by wave B. Thirteen files, every app
typechecking, and the changed screens looked at on a phone viewport: the
customer home and login, the rider login, preferences and account. What the
sweep found beyond the first table: three bilingual strings on the customer
login (`Anyị ga-eziga koodu`, `Nọmba ekwentị`, `Zipu koodu`), two more `Zipu m`
on the errand page, `Ọsọ · Errand for riders` on the rider account, and the
rider login's `<h1>` — which was the word `Ọsọ` itself, now `Errand`.

What stayed, deliberately: Eke, Orie, Afọ and Nkwọ on the market strip; the
`Ndeewo!` greeting in `auth.otp_sms_template`; the `latin-ext` font subset in
the customer layout, **which the market-day names need** — dropping it would
have broken the very words the owner said not to touch; and `Ọsọ`/`Ahịa` as the
design systems' names in code comments and identifiers (`createAhiaColumnHelper`,
`components/oso/`), which no user reads.

The owner: "english only, cleans igbo … just those places we have like Zipu m,
Ọsọ and co, **not** the EKE, ORIE, AFOR, NKWO — do not touch the market days and
related … unless we may have like in the sms or whatsapp message like greetings
Ndeewo! and related."

**Comes out** — every mixed English/Igbo label a user reads:

| Where                                                                    | Today                 | Becomes                                |
| ------------------------------------------------------------------------ | --------------------- | -------------------------------------- |
| `customer-pwa/src/components/errand-card.tsx:10`                         | `Zipu m`              | `Custom errand`                        |
| `customer-pwa/src/lib/catalogue/presentation.ts:111`                     | `Zipu m`              | `Custom errand`                        |
| `admin-web` feature flags, three `key-meta.ts` labels                    | `(Zipu m)`            | drop the parenthetical                 |
| `runner-pwa/src/app/(runner)/preferences/page.tsx:31`                    | `Make Ọsọ …`          | `Make the app comfortable to look at.` |
| `runner-pwa/src/app/kit/page.tsx`, `vendor-pwa/src/app/kit/kit-demo.tsx` | `Ọsọ kit`, `Ahịa kit` | `Rider kit`, `Stall kit`               |

**Stays, explicitly:** Eke, Orie, Afọ and Nkwọ and everything market-day;
Umunnachi and every village and place name; stall names as their owners wrote
them; **the `Ndeewo!` greeting in `auth.otp_sms_template`** — the owner allows
Igbo greetings in SMS and WhatsApp messages. `Ọsọ` and `Ahịa` remain the names
of the two design systems in `docs/` and in code comments; they are not user
copy.

Search the whole app for any other Igbo interface string before you finish, and
list what you found in your report — the table above is what one sweep found,
not a promise that it is everything.

## E2 — A rider support line, and support hours that can hide Call (F30)

`support.runner_phone` (empty = the shared number), `support.open` and
`support.close` (empty = always on, which is today). The rider support page uses
the rider number when it is set. Hiding Call outside hours is off unless both
hours are set.

## E3 — Platform hours can be enforced, off by default (F38)

`hours.enforce_platform_hours` (default **off** = today's behaviour: hours are
information, nothing is refused) and an optional per-stall auto-close. The
platform hours are shown nowhere today — fix that too, or the setting sits
behind a screen nobody sees.

## E4 — Stock can become a real count, off by default (F39)

`catalogue.track_stock` (default **off**). Off is today: stock is checked at
checkout and never decremented. On decrements at checkout and restores on a
cancel or refund — build the reader behind the switch, do not switch it on.

## E5 — Stalls and riders can ask to join (F40)

A phone/WhatsApp apply link, reading `support.phone` / `support.whatsapp`, on
the marketing site and wherever an applicant lands. **No form**: the owner
agreed a real application form ships only once a named person reviews them
(F32), and nobody is named yet. `onboarding.self_serve_enabled` ships off,
ready for that form.

## E6 — The tip default stays nothing (F45)

`orders.tip_default_kobo` (default **0** = nothing preselected, which is what
ships). The picker reads it; 0 means no preselection, never a hidden ₦200.

## E7 — The errand handover copy stops saying "the stall" (F36)

A custom errand shows a handover code with copy written for a stall order. Fix
the words now; whether an errand ends with a code, a photo or nothing is decided
in the errand build.

## Already satisfied by an earlier build — verify, do not rebuild

| Answer             | Why nothing is owed                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| F19                | `pricing.runner_commission_pct` (10) and `pricing.runner_commission_max_kobo` (₦200) are both editable on Settings → Pricing |
| F31                | Done 2026-09-19: both promise texts emptied (`20260919000090`)                                                               |
| F41                | `orders.max_active_per_customer` is wired and empty — no limit, enforced when set                                            |
| F56                | The stuck-dispatch threshold is 10 minutes in the setting and in both views                                                  |
| F33, F34, F35, F47 | Nothing to build: no kit, cash stays off, the debt card stays where it is, announcements do not exist yet                    |
| F10, F11, F12      | Defaults recorded for the day those features are built; nothing today                                                        |

## What runs after this build (F53)

The owner agreed the order: **A-B2** (keep looking for a rider when the first
offers fail), then **C-B1** (spend wallet credit at checkout), then **A-B3**.
Every money value a setting from day one.
