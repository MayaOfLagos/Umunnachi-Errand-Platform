# Edge Functions

Deno-runtime serverless functions. Deployed with `supabase functions deploy <name> --use-api`
(no Docker needed). Shared helpers live in `_shared/` (`http.ts` responses + error
handling, `auth.ts` caller resolution + vendor audit, `paystack.ts` Paystack client +
webhook signature) and are bundled into every function that imports them.

| Function           | Purpose                                                                                           | Auth                                              | Secrets                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| `dispatch-order`   | Find nearby runners for a `ready_for_pickup` order, offer, expand radius, or fail the order        | service role, admin JWT, or the vendor owner's JWT | —                                                           |
| `bank-resolve`     | `GET` Paystack bank list (cached 24 h); `POST` verify an account and save it to `vendor_bank_accounts` | vendor owner JWT (service/admin with `vendor_id`) | `PAYSTACK_SECRET_KEY`                                        |
| `billing-checkout` | Initialise a Paystack transaction for a plan (₦0 plans apply at once)                             | vendor owner JWT                                  | `PAYSTACK_SECRET_KEY`                                        |
| `billing-verify`   | Verify a reference on return and apply it (`billing_apply_payment`, idempotent)                   | vendor owner JWT                                  | `PAYSTACK_SECRET_KEY`                                        |
| `paystack-webhook` | `charge.success` (subscriptions) → `billing_apply_payment`; `charge.failed` → mark pending failed | none (`--no-verify-jwt`), HMAC-SHA512 signature   | `PAYSTACK_WEBHOOK_SECRET` or `PAYSTACK_SECRET_KEY`           |
| `send-sms`         | Supabase Auth "Send SMS" hook → Termii, or logs the OTP when Termii is unset (dev)                 | Standard Webhooks signature                       | `SEND_SMS_HOOK_SECRET`, optional `TERMII_API_KEY`, `TERMII_SENDER_ID` |

Every Paystack-backed function answers `{ configured: false }` (HTTP 200; webhook 503)
while `PAYSTACK_SECRET_KEY` is unset — the apps render a "not configured" state and never
fake success. Secrets are set with `supabase secrets set NAME=value` (or Dashboard →
Edge Functions → Secrets) and are never stored in the database.

## Local dev

```bash
supabase functions serve <name> --env-file .env.local
```

## Deploy

```bash
supabase functions deploy bank-resolve billing-checkout billing-verify dispatch-order --use-api
supabase functions deploy paystack-webhook send-sms --no-verify-jwt --use-api
supabase secrets set PAYSTACK_SECRET_KEY=sk_test_xxx
```

## Conventions

- Decide the caller yourself (`resolveCaller` / `requireVendor`): the gateway's JWT check lets the anon key through.
- Webhook handlers verify the provider signature on the raw body **before** parsing it.
- State changes go through the idempotent SQL functions (`billing_apply_payment` is keyed on the provider reference).
- Write a `vendor_audit_log` row (`vendorAudit`) for anything done on a vendor's behalf.
- Log to the function logs, never return secrets or raw provider errors with keys in them.
