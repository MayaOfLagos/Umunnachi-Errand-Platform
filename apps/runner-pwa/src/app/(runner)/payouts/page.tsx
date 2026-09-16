import type { Metadata } from 'next';
import { CircleCheckIcon, ClockIcon, WalletIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { Money } from '@/components/oso/display';
import { PageHeader } from '@/components/oso/page-header';
import { StatCard, StatGrid } from '@/components/oso/stat-card';
import { ErrorState } from '@/components/oso/states';
import { formatNaira } from '@/lib/format';
import { readPayoutOptions } from '@/lib/money';
import { getRunnerContext } from '@/lib/runner';
import { getSupportLinks } from '@/lib/settings';
import { BankAccountsCard } from './_components/bank-accounts-card';
import { PayoutsHistory } from './_components/payouts-history';
import { RequestPayoutDrawer } from './_components/request-payout-drawer';

export const metadata: Metadata = { title: 'Payouts' };

/** `runner_wallet_summary.payout_blocked_reason` → the sentence under the button. */
function blockedReasonCopy(
  reason: string | null,
  bankAccountsCount: number,
  minPayoutKobo: number,
): string | undefined {
  switch (reason) {
    case 'no_verified_account':
      return bankAccountsCount === 0
        ? 'Add a bank account first.'
        : 'Verify a bank account before requesting a payout.';
    case 'payout_in_progress':
      return 'You already have a payout in progress.';
    case 'below_minimum':
      return `You need at least ${formatNaira(minPayoutKobo)} in your balance.`;
    default:
      return undefined;
  }
}

export default async function PayoutsPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader title="Payouts" description="Move money from your wallet to your bank." />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }
  const runnerId = ctx.runner.id;
  const sb = await createServerClient();

  const [
    { data: summary },
    { data: accounts, error: accountsError },
    { data: payouts, error: payoutsError },
    { data: optionsJson },
    support,
  ] = await Promise.all([
    sb.from('runner_wallet_summary').select('*').eq('runner_id', runnerId).maybeSingle(),
    sb
      .from('runner_bank_accounts')
      .select('*')
      .eq('runner_id', runnerId)
      .order('is_default', { ascending: false })
      .order('verified', { ascending: false })
      .order('created_at', { ascending: false }),
    sb
      .from('runner_payouts')
      .select('*')
      .eq('runner_id', runnerId)
      .order('requested_at', { ascending: false })
      .limit(50),
    // What each speed costs, resolved from the plan. The drawer states the fee
    // before anything is confirmed, and the RPC resolves it again server-side
    // so the client is never part of the arithmetic.
    sb.rpc('runner_payout_options'),
    getSupportLinks('Hello Errand, I am a rider. Please add my bank account for payouts. '),
  ]);
  const payoutOptions = readPayoutOptions(optionsJson);

  const bankAccounts = accounts ?? [];
  const verifiedAccounts = bankAccounts.filter((a) => a.verified);
  const balanceKobo = summary?.balance_kobo ?? 0;
  const minPayoutKobo = summary?.min_payout_kobo ?? 100_000;
  const canRequest = summary?.can_request_payout === true;
  const disabledReason = blockedReasonCopy(
    summary?.payout_blocked_reason ?? null,
    bankAccounts.length,
    minPayoutKobo,
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Payouts"
        description="Move money from your wallet to your bank."
        info="A payout goes to a bank account you have verified. It leaves your available balance the moment you request it — it does not sit there twice while it is on its way. Your normal payout is free, always, on every plan. Instant payout is the only one that costs anything, it is optional, and the fee is on screen before you confirm."
      />

      <StatGrid>
        <StatCard
          title="Available balance"
          value={<Money kobo={balanceKobo} size="value" />}
          icon={WalletIcon}
          tone="go"
          hint="What you can request today"
        />
        <StatCard
          title="Pending payouts"
          value={<Money kobo={summary?.pending_payouts_kobo} size="value" />}
          icon={ClockIcon}
          hint={
            summary?.pending_payouts_count
              ? `${summary.pending_payouts_count} in progress`
              : 'Nothing in progress'
          }
        />
        <StatCard
          title="Paid out all-time"
          value={<Money kobo={summary?.paid_out_all_time_kobo} size="value" />}
          icon={CircleCheckIcon}
          hint={
            summary?.payouts_paid_count
              ? `${summary.payouts_paid_count} payouts completed`
              : 'None yet'
          }
        />
      </StatGrid>

      <RequestPayoutDrawer
        balanceKobo={balanceKobo}
        minPayoutKobo={minPayoutKobo}
        canRequest={canRequest}
        disabledReason={disabledReason}
        verifiedAccounts={verifiedAccounts}
        options={payoutOptions}
      />

      {accountsError ? (
        <ErrorState message="Could not load your bank accounts. Refresh to try again." />
      ) : (
        <BankAccountsCard accounts={bankAccounts} support={support} />
      )}

      {payoutsError ? (
        <ErrorState message="Could not load your payout history. Refresh to try again." />
      ) : (
        <PayoutsHistory payouts={payouts ?? []} />
      )}
    </div>
  );
}
