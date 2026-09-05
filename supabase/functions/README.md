# Edge Functions

Deno-runtime serverless functions. Deployed with `supabase functions deploy <name>`.

Planned functions (see `docs/ROADMAP.md` for timing):

| Function | Purpose | Roadmap month |
|---|---|---|
| `dispatch-order` | On new order, find nearby runners via PostGIS, broadcast 15–18s offer, first-accept-wins | Month 3 |
| `paystack-webhook` | Verify signature, update `payment_intents`, credit wallet or advance order | Month 2 |
| `flutterwave-webhook` | Same, for Flutterwave | Month 2 |
| `stripe-webhook` | Same, for diaspora orders | Month 4 |
| `pricing-quote` | Calculate delivery fee from pickup/dropoff coords + item weight | Month 2 |
| `send-notification` | Fan out to Web Push + SMS (Termii) + WhatsApp + email based on user prefs | Month 2 |
| `weekly-payout` | Scheduled — settle runner + vendor earnings via Paystack Transfers | Month 3 |
| `credit-referral` | On invitee's first eligible order, credit both parties' wallets | Month 4 |

## Local dev

```bash
supabase functions serve <name> --env-file .env.local
```

## Deploy

```bash
supabase functions deploy <name>
supabase secrets set --env-file .env.production
```

## Conventions

- All webhook handlers verify the provider signature **before** parsing the body
- All state changes use idempotency keys (from `x-idempotency-key` header)
- Use the service-role Supabase client (`@errand/api-client/admin`) for RLS-bypassing writes
- Log to `notification_log` / `audit_log` before returning success
