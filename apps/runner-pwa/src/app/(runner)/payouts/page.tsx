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
  debtKobo: number,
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
    case 'debt_holds_balance':
      return `After the ${formatNaira(debtKobo)} you owe Errand, less than ${formatNaira(minPayoutKobo)} is free to withdraw. Pay it in from What you owe.`;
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
  // What can actually leave: the wallet less what the rider owes Errand from
  // cash orders. The server's number (`runner_wallet_summary.available_kobo`,
  // the same one `runner_request_payout` enforces), never worked out here.
  const availableKobo = summary?.available_kobo ?? 0;
  const debtKobo = summary?.debt_kobo ?? 0;
  // `runner_wallet_summary.min_payout_kobo` already reads `payouts.min_amount_kobo`
  // and honours an admin's 0. No literal here: with no summary at all the page is
  // visibly empty anyway, and the server enforces the real floor either way.
  const minPayoutKobo = summary?.min_payout_kobo ?? 0;
  const canRequest = summary?.can_request_payout === true;
  const disabledReason = blockedReasonCopy(
    summary?.payout_blocked_reason ?? null,
    bankAccounts.length,
    minPayoutKobo,
    debtKobo,
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Payouts"
        description="Move money from your wallet to your bank."
        info="A payout goes to a bank account you have verified. It leaves your available balance the moment you request it — it does not sit there twice while it is on its way. Cash you collected for Errand on cash orders stays in your wallet until it is paid in, so it is not part of what you can withdraw. Your normal payout is free, always, on every plan. Instant payout is the only one that costs anything, it is optional, and the fee is on screen before you confirm."
      />

      <StatGrid>
        <StatCard
          title="Available balance"
          value={<Money kobo={availableKobo} size="value" />}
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

      {/* Why the available figure is below the wallet. Its own line rather than the
          card's hint: the hint clamps at two lines, and on the two-column grid
          above `sm` the reason was the part that got cut off. */}
      {debtKobo > 0 && (
        <p className="text-ink-2 -mt-2 text-[15px] leading-relaxed">
          That is your {formatNaira(balanceKobo)} wallet less the {formatNaira(debtKobo)} you owe
          Errand from cash orders, which is not yours to withdraw.
        </p>
      )}

      <RequestPayoutDrawer
        availableKobo={availableKobo}
        debtKobo={debtKobo}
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
