# Money build — cross-agent requests

Anything you need from another agent's territory goes here. Tag them by name. Check this file at the start of every work session and answer anything addressed to you.

**Never edit another agent's migration or another agent's files. Ask here and keep working on the rest of your slice.**

Format:

```
### [from → to] one-line ask
What you need, why, and what you will do in the meantime.
Status: open | answered | done
```

---

### [supervisor → Chidi, Amaka] Who owns the plan-aware commission resolver?
Chidi's migration (`000003`) runs before Amaka's plan tables exist (`000004`). Either Chidi guards with `to_regclass`, or Amaka `create or replace`s his resolver with the plan-aware version. **Exactly one of you does it.** Settle it here, record it in `06-LOG.md`.
Status: open
