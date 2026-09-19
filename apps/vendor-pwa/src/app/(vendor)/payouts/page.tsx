import type { Metadata } from 'next';
import { CircleCheckIcon, ClockIcon, WalletIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/ahia/display';
import { LockedState } from '@/components/ahia/gate';
import { StatCard } from '@/components/ahia/stat-card';
import { ErrorState } from '@/components/ahia/states';
import { formatNaira } from '@/lib/format';
import { getSupportLinks } from '@/lib/settings';
import { featureLock, getVendorContext } from '@/lib/vendor';
import { BankAccountsCard } from './_components/bank-accounts-card';
import { PayoutsHistory } from './_components/payouts-history';
import { RequestPayoutDialog } from './_components/request-payout-dialog';

export const metadata: Metadata = { title: 'Payouts' };

export default async function PayoutsPage() {
  const lock = await featureLock('payouts');
  if (lock) return <LockedState feature="payouts" reason={lock.reason} />;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const [
    { data: summary },
    { data: accounts, error: accountsError },
    { data: payouts, error: payoutsError },
    support,
  ] = await Promise.all([
    sb.from('vendor_wallet_summary').select('*').eq('vendor_id', vendorId).maybeSingle(),
    sb
      .from('vendor_bank_accounts')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false }),
    sb
      .from('vendor_payouts')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('requested_at', { ascending: false })
      .limit(50),
    getSupportLinks(
      `Hello Errand, this is ${ctx?.vendor?.displayName ?? 'a stall'}. Please add my bank account for payouts. `,
    ),
  ]);

  const bankAccounts = accounts ?? [];
  const verifiedAccounts = bankAccounts.filter((a) => a.verified);
  const balanceKobo = summary?.balance_kobo ?? 0;
  // `vendor_wallet_summary.min_payout_kobo` already reads `payouts.min_amount_kobo`
  // and honours an admin's 0. No literal here: with no summary the page is
  // visibly empty anyway, and the server enforces the real floor either way.
  const minPayoutKobo = summary?.min_payout_kobo ?? 0;
  const canRequest = summary?.can_request_payout === true;

  let disabledReason: string | undefined;
  if (verifiedAccounts.length === 0) {
    disabledReason =
      bankAccounts.length === 0
        ? 'Add a bank account first.'
        : 'Verify a bank account before requesting a payout.';
  } else if ((summary?.pending_payouts_count ?? 0) > 0) {
    disabledReason = 'You already have a payout in progress.';
  } else if (balanceKobo < minPayoutKobo) {
    disabledReason = `You need at least ${formatNaira(minPayoutKobo)} in your balance.`;
  }

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Payouts"
        description="Move money to your bank."
        info="A payout goes to a bank account you have verified. It leaves your available balance the moment you request it and cannot be cancelled once the transfer is on its way."
        actions={
          <RequestPayoutDialog
            balanceKobo={balanceKobo}
            minPayoutKobo={minPayoutKobo}
            canRequest={canRequest}
            disabledReason={disabledReason}
            verifiedAccounts={verifiedAccounts}
          />
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Available balance"
          value={formatNaira(balanceKobo)}
          icon={WalletIcon}
          tone="good"
          hint="What you can request today"
        />
        <StatCard
          title="Pending payouts"
          value={formatNaira(summary?.pending_payouts_kobo)}
          icon={ClockIcon}
          tone="warn"
          hint={
            summary?.pending_payouts_count
              ? `${summary.pending_payouts_count} in progress`
              : 'Nothing in progress'
          }
        />
        <StatCard
          title="Paid out all-time"
          value={formatNaira(summary?.paid_out_all_time_kobo)}
          icon={CircleCheckIcon}
          hint={
            summary?.payouts_paid_count
              ? `${summary.payouts_paid_count} payouts completed`
              : 'None yet'
          }
        />
      </div>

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
