import { PlugZapIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * Shown above /payouts whenever `PAYSTACK_SECRET_KEY` is absent. It says what will actually
 * happen rather than hiding the buttons: approving still moves the payout to Processing and
 * records why it stopped there, so nothing is silently lost and the operator knows to pay
 * from the bank portal and mark the payout by hand.
 */
export function ProviderNotConfiguredBanner() {
  return (
    <Alert>
      <PlugZapIcon />
      <AlertTitle>Paystack is not configured</AlertTitle>
      <AlertDescription>
        <p>
          No Paystack key is set on this server, so no transfer can be sent from here.
          Approving a payout still reserves it and moves it to Processing, with &ldquo;provider
          not configured&rdquo; recorded as the reason it stopped there.
        </p>
        <p>
          Pay from the bank portal, then use <strong>Mark paid</strong> on the row and paste
          the bank&rsquo;s reference so the payout and the ledger match.
        </p>
      </AlertDescription>
    </Alert>
  );
}
