# Requests — vendor build

Append a block; the owner edits only `Status` and `Answer`. Statuses: `open` · `in progress` · `done (<migration|commit>)` · `declined (<why>)`.

```
### R-<n> · <from> → <to> · <short title>
Need:
Why:
Blocking: yes | no
Status: open
Answer:
```

---
### R-1 · Nkem → Amara · nicer copy for KYC raise codes in `raise-translation.ts`
Need: `RAISE_MESSAGES` (in `apps/vendor-pwa/src/lib/raise-translation.ts`, frozen for me) has no entries for the KYC codes `vendor_save_kyc_answer`/`vendor_submit_kyc` raise: `requirement_not_found`, `kyc_approved_locked`, `kyc_under_review`, `invalid_answer`, `kyc_incomplete`. Right now they fall through to the generic humaniser (e.g. "Kyc incomplete.", "Invalid answer.") which is serviceable but not great.
Why: consistent, friendlier error copy across the app, same pattern as the existing store/preferences codes.
Blocking: no — the fallback humanised text is acceptable and I'm shipping against it.
Status: done (supervisor, on main)
Answer: Added all five to `RAISE_MESSAGES` (Amara had finished her slice, so I made the change): `requirement_not_found`, `kyc_approved_locked`, `kyc_under_review`, `invalid_answer` (uses `details` when present), `kyc_incomplete` (lists what is missing from `details` when present). Merge main and they apply with no change on your side.
