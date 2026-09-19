import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatusBadge } from '@/components/admin/status-badge';
import { loadBillingFeatures } from '@/components/vendor-admin/_lib/features-server';
import { RunnerHeaderActions } from './_components/runner-header-actions';
import { RunnerBillingTab } from './_components/runner-billing-tab';
import { RunnerDebtTab } from './_components/runner-debt-tab';
import { RunnerEarningsTab } from './_components/runner-earnings-tab';
import { RunnerKycTab } from './_components/runner-kyc-tab';
import { RunnerPerformanceTab } from './_components/runner-performance-tab';
import { RunnerLogsTab } from './_components/runner-logs-tab';
import { RunnerOverviewTab } from './_components/runner-overview-tab';
import { RunnerPayoutsTab } from './_components/runner-payouts-tab';
import { RunnerTabs } from './_components/runner-tabs';
import { RunnerTripsTab } from './_components/runner-trips-tab';
import { RunnerWalletTab } from './_components/runner-wallet-tab';
import {
  loadRunner,
  loadRunnerAuditLog,
  loadRunnerBankAccounts,
  loadRunnerDebt,
  loadRunnerDebtLedger,
  loadRunnerPlanFeatures,
  loadRunnerFeatureOverrides,
  loadRunnerKycAnswers,
  loadRunnerKycSummary,
  loadRunnerMoney,
  loadRunnerPayouts,
  loadRunnerPlans,
  loadRunnerSubscriptionHistory,
  loadRunnerTrips,
  loadRunnerWalletLedger,
  loadRunnerWalletRecon,
  loadRunnerWalletSummary,
} from './_lib/queries';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const { row } = await loadRunner(id);
  return { title: row?.name ?? 'Runner' };
}

export default async function RunnerDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { tab } = await searchParams;
  const { row: runner, error } = await loadRunner(id);

  if (!error && !runner) notFound();

  if (error || !runner) {
    return (
      <PageShell
        crumbs={[
          { label: 'Fulfillment' },
          { label: 'Runners', href: '/runners' },
          { label: 'Runner' },
        ]}
      >
        <PageHeader title="Runner" backHref="/runners" backLabel="Runners" />
        <ErrorState title="Couldn't load this runner" message={error ?? undefined} />
      </PageShell>
    );
  }

  const [
    trips,
    walletSummary,
    walletLedger,
    walletRecon,
    bankAccounts,
    payouts,
    kycSummary,
    kycAnswers,
    auditLog,
    money,
    plans,
    subPayments,
    planFeatures,
    featureOverrides,
    debt,
    debtLedger,
    runnerFeatures,
  ] = await Promise.all([
    loadRunnerTrips(id),
    loadRunnerWalletSummary(id),
    loadRunnerWalletLedger(id),
    loadRunnerWalletRecon(id),
    loadRunnerBankAccounts(id),
    loadRunnerPayouts(id),
    loadRunnerKycSummary(id),
    loadRunnerKycAnswers(id),
    loadRunnerAuditLog(id),
    loadRunnerMoney(id),
    loadRunnerPlans(),
    loadRunnerSubscriptionHistory(id),
    loadRunnerPlanFeatures(id),
    loadRunnerFeatureOverrides(id),
    loadRunnerDebt(id),
    loadRunnerDebtLedger(id),
    // What a rider feature switch may offer: the keys the platform really
    // enforces, never a list written in this app.
    loadBillingFeatures('runner'),
  ]);

  const providerConfigured = Boolean(process.env.PAYSTACK_SECRET_KEY);

  return (
    <PageShell
      crumbs={[
        { label: 'Fulfillment' },
        { label: 'Runners', href: '/runners' },
        { label: runner.name ?? 'Runner' },
      ]}
    >
      <PageHeader
        backHref="/runners"
        backLabel="Runners"
        title={runner.name ?? 'Runner'}
        badge={<StatusBadge kind="runner" value={runner.status} dot />}
        meta={
          <>
            <span>{runner.phone ?? 'No phone on file'}</span>
            <span>
              {runner.rating_avg != null ? `${runner.rating_avg.toFixed(1)}★` : 'No ratings yet'} ·{' '}
              {runner.trips_count ?? 0} trips
            </span>
            {runner.village_name && <span>{runner.village_name}</span>}
          </>
        }
        actions={<RunnerHeaderActions runner={runner} />}
      />

      <RunnerTabs
        overview={<RunnerOverviewTab runner={runner} />}
        billing={
          <RunnerBillingTab
            runnerId={id}
            runnerName={runner.name ?? 'this runner'}
            money={money}
            plans={plans}
            payments={subPayments}
            planFeatures={planFeatures}
            overrides={featureOverrides}
            features={runnerFeatures}
          />
        }
        earnings={<RunnerEarningsTab money={money} wallet={walletSummary} trips={trips} />}
        debt={
          <RunnerDebtTab
            runnerId={id}
            runnerName={runner.name ?? 'this runner'}
            money={money}
            debt={debt}
            ledger={debtLedger}
          />
        }
        performance={
          <RunnerPerformanceTab
            runnerId={id}
            runnerName={runner.name ?? 'this runner'}
            money={money}
          />
        }
        trips={<RunnerTripsTab runnerId={id} trips={trips} />}
        wallet={
          <RunnerWalletTab
            runnerId={id}
            runnerName={runner.name}
            summary={walletSummary}
            ledger={walletLedger}
            recon={walletRecon}
            bankAccounts={bankAccounts}
          />
        }
        payouts={<RunnerPayoutsTab payouts={payouts} providerConfigured={providerConfigured} />}
        kyc={
          <RunnerKycTab
            runnerId={id}
            runnerName={runner.name ?? 'this runner'}
            summary={kycSummary}
            answers={kycAnswers}
          />
        }
        logs={<RunnerLogsTab rows={auditLog} />}
        defaultTab={tab}
      />
    </PageShell>
  );
}
