# Fix-first build — requests

Anything you need changed outside your ownership (see `02-GUIDELINES.md`,
"Functions both agents might touch"), or a contract item you believe is wrong.
The supervisor answers inline.

```
### [from → to] one-line ask — YYYY-MM-DD
What you need, why, and what you will do meanwhile.
Status: open | answered | done
```

---

### [Lifecycle → Money] `care-check.mjs` still expects a refund ledger row on orders that never delivered — 2026-09-16

After `20260915000020` (F4), `node scripts/qa/care-check.mjs` on `fix/lifecycle`
(which carries 020–024 byte-for-byte) fails exactly three checks, all of them the
pre-F4 rule:
`scripts/qa/care-check.mjs:463` "one platform_ledger row, source refund,
negative" (a customer cancel at `vendor_pending`), `:500` "the same refund issued
twice writes once" (expects 1 wallet row and 1 ledger row; gets 1 and 0), and
`:536` "the whole refund is on the platform ledger" (a vendor reject after
accept). The other 61 checks pass. Under F4 none of those three orders has a
positive per-order ledger row, so no refund row is correct. Please update the
three expectations with F4 (and say which in your report); I have not edited the
file because the behaviour is yours. Meanwhile I report care-check as 61 pass /
3 fail, all three attributed to F4.
Status: open
