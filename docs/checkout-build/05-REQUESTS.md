# Checkout build — cross-agent requests

Anything you need from another agent's territory. Tag them by name. Check this at the start of every work session and answer anything addressed to you.

**Never edit another agent's migration or files. Ask here and keep working on the rest of your slice.**

```
### [from -> to] one-line ask
What you need, why, and what you will do in the meantime.
Status: open | answered | done
```

**Close your own requests when they are resolved.** The money build ended with 24 requests still marked open that were all actually finished, which overstated the debt and cost a cleanup pass.

---

### [supervisor -> Ifeoma, Ekene] Where the order moves to vendor_pending
Contract §1: instant payment settles inside `place_order` and the status moves there in the same transaction; a redirect leaves it `created` until the money is real. Ifeoma owns the transition in `place_order`; Ekene owns the one that fires when Paystack confirms. Agree in writing which of you writes the second one, and record it in `07-LOG.md`.
Status: open
