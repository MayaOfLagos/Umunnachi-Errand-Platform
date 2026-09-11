import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import {
  BanknoteIcon,
  HandCoinsIcon,
  ReceiptTextIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  type LucideIcon,
} from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { Card, Row, Rows } from '@/components/oso/surface';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState, ErrorState } from '@/components/oso/states';
import { ListCard, ListStack, type MedallionTone } from '@/components/oso/list-card';
import { formatNaira, humanize } from '@/lib/format';
import { getRunnerContext } from '@/lib/runner';
import { RepayDrawer } from './_components/repay-drawer';

export const metadata: Metadata = { title: 'What you owe' };

/**
 * What the rider owes Errand from cash deliveries.
 *
 * Two rules decide everything on this screen.
 *
 * **It does not exist at zero.** A rider who has never taken a cash order — and
 * that is every rider today, because `runner.cash_enabled` ships false — never
 * sees this page, no card on the wallet, no row in Account. Landing here with a
 * clean slate sends you back to the wallet rather than showing an empty ledger,
 * because "you owe ₦0" is a warning about something that has not happened.
 *
 * **The tone is sober, not punitive.** This is Errand's money the rider is
 * holding, not a penalty: they took cash from a customer and part of it belongs
 * to the stall and to Errand. `runner_debt_summary.headline` is Emeka's own
 * sentence and it is rendered as written. The only red on the page is the
 * ceiling, where it is load-bearing — that rider cannot go online.
 */
const DEFAULT_TILE: { icon: LucideIcon; tone: MedallionTone } = {
  icon: RotateCcwIcon,
  tone: 'neutral',
};

const REASON_TILE: Record<string, { icon: LucideIcon; tone: MedallionTone }> = {
  cash_collected: { icon: HandCoinsIcon, tone: 'neutral' },
  earnings_applied: { icon: BanknoteIcon, tone: 'go' },
  repayment: { icon: BanknoteIcon, tone: 'go' },
  written_off: { icon: ShieldCheckIcon, tone: 'go' },
  adjustment: { icon: RotateCcwIcon, tone: 'neutral' },
};

export default async function DebtPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader title="What you owe" />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }
  const runnerId = ctx.runner.id;
  const sb = await createServerClient();

  const [{ data: debt, error }, { data: entries }] = await Promise.all([
    sb.from('runner_debt_summary').select('*').eq('runner_id', runnerId).maybeSingle(),
    sb
      .from('runner_debt_entries')
      .select('*')
      .eq('runner_id', runnerId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (error) {
    return (
      <>
        <PageHeader title="What you owe" />
        <ErrorState message="Could not load this. Refresh to try again." />
      </>
    );
  }

  const owed = debt?.debt_kobo ?? 0;
  // Hidden entirely at zero — not an empty state, not a page at all.
  if (owed <= 0) redirect('/wallet');

  const blocked = debt?.over_ceiling === true;
  const rows = entries ?? [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="What you owe"
        backHref="/wallet"
        backLabel="Wallet"
        description="Errand’s share of the cash you collected."
        info="On a cash delivery the customer pays you the whole order, so part of what is in your pocket belongs to the stall and to Errand. This is that part. Your earnings on later trips clear it on their own, and you can pay it in from your wallet any time. It is not a fine and it does not affect your rating, your grade or your trip history."
      />

      <Card className="flex flex-col gap-3">
        <div>
          <p className="text-label">You owe Errand</p>
          <Money kobo={owed} size="figure" className="mt-1 block" />
        </div>

        {debt?.headline && (
          <p className="text-ink-2 text-[15px] leading-relaxed">{debt.headline}</p>
        )}

        {blocked && (
          <p className="bg-stop-wash text-stop-ink rounded-control p-3.5 text-[14px] leading-snug">
            <span className="font-semibold">You cannot go online until some of this is paid.</span>{' '}
            The most Errand lets a rider hold is {formatNaira(debt?.max_debt_kobo)}. Nothing else
            about your account changes — your wallet, your payouts, your rating and your trips are
            all untouched.
          </p>
        )}

        <Rows>
          <Row label="Cash you collected" value={<Money kobo={debt?.incurred_kobo} />} />
          <Row
            label="Cleared by your earnings"
            value={<Money kobo={debt?.applied_kobo} tone="credit" sign={false} />}
          />
          <Row
            label="Paid in from your wallet"
            value={<Money kobo={debt?.repaid_kobo} tone="credit" sign={false} />}
          />
          {(debt?.written_off_kobo ?? 0) > 0 && (
            <Row label="Written off by Errand" value={<Money kobo={debt?.written_off_kobo} />} />
          )}
          <Row label="In your wallet now" value={<Money kobo={debt?.wallet_balance_kobo} />} />
        </Rows>
      </Card>

      <RepayDrawer
        debtKobo={owed}
        balanceKobo={debt?.wallet_balance_kobo ?? 0}
        maxRepayableKobo={debt?.max_repayable_kobo ?? 0}
        canRepay={debt?.can_repay === true}
        blockedReason={debt?.repay_blocked_reason ?? null}
      />

      {debt?.auto_apply_earnings && (
        <p className="text-ink-3 px-1 text-[13.5px] leading-relaxed">
          You do not have to do anything. What you earn goes against this first, automatically,
          until it is clear.
        </p>
      )}

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-card-title">Every movement</h2>
          <p className="text-meta mt-0.5">Newest first</p>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={ReceiptTextIcon}
            title="Nothing here yet"
            description="Cash you collect and every naira that clears it shows up here."
          />
        ) : (
          <ListStack>
            {rows.map((row) => {
              const tile = REASON_TILE[row.reason ?? ''] ?? DEFAULT_TILE;
              const incurred = (row.signed_kobo ?? 0) > 0;
              return (
                <ListCard
                  key={row.id}
                  icon={tile.icon}
                  tone={incurred ? 'neutral' : tile.tone}
                  title={row.label ?? humanize(row.reason ?? undefined)}
                  subtitle={row.order_ref ? `Order #${row.order_ref}` : (row.note ?? undefined)}
                  meta={
                    <>
                      <RelativeTime value={row.created_at} /> · left owing{' '}
                      {formatNaira(row.balance_after)}
                    </>
                  }
                  // A positive row is cash that arrived in the rider's pocket
                  // and is now owed; a negative one is money that cleared it.
                  // Green is the reduction, and nothing here is red.
                  amount={
                    <Money
                      kobo={row.signed_kobo}
                      tone={incurred ? 'neutral' : 'credit'}
                      sign
                      size="inline"
                    />
                  }
                />
              );
            })}
          </ListStack>
        )}
      </section>
    </div>
  );
}
