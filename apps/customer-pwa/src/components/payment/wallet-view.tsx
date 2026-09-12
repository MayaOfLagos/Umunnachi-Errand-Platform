'use client';

/**
 * The wallet, on real rows.
 *
 * Everything here was a fixture until the payment slice: the balance, the month
 * summary and every transaction came out of `src/data/wallet.ts`, which is now
 * deleted. The numbers below are the customer's own `wallets` row and their own
 * `wallet_transactions`, read under RLS by the page that renders this.
 *
 * The layout is the one that was approved — balance card, two actions, three
 * stats, the referral banner, filters, ledger. What changed is where the numbers
 * come from and which buttons do something.
 */
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Gift, Plus, Wallet as WalletIcon } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { TopUpDrawer } from '@/components/payment/top-up-drawer';
import { TransactionDrawer } from '@/components/payment/transaction-drawer';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import type { WalletTx, WalletTxKind, WalletView } from '@/lib/payments';

const FILTERS: { id: 'all' | WalletTxKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'spend', label: 'Errands' },
  { id: 'fund', label: 'Top-ups' },
  { id: 'tip', label: 'Tips' },
  { id: 'refund', label: 'Refunds' },
];

interface Props {
  wallet: WalletView;
  minTopUpKobo: number;
  /** From `payments.card_enabled` — a top-up is a card payment, so it is gated by the same switch. */
  topUpAvailable: boolean;
}

export function WalletViewClient({ wallet, minTopUpKobo, topUpAvailable }: Props) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [topUp, setTopUp] = useState(false);
  /** The transaction whose detail drawer is open, or null. */
  const [detail, setDetail] = useState<WalletTx | null>(null);
  const [withdraw, setWithdraw] = useState(false);

  const visible =
    filter === 'all' ? wallet.transactions : wallet.transactions.filter((t) => t.kind === filter);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 hidden md:block">
        <h1 className="font-display text-ink text-3xl font-bold">Wallet</h1>
        <p className="text-ink-muted mt-1">Manage your Errand balance</p>
      </div>

      {/* Balance card */}
      <div className="rounded-xl2 from-ink to-ink-soft shadow-float relative overflow-hidden bg-gradient-to-br p-6 text-white md:p-8">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-orange-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl" />

        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Errand balance
            </p>
            <p className="font-display mt-2 text-4xl font-bold md:text-5xl">
              {formatNaira(wallet.balanceKobo)}
            </p>
          </div>
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 backdrop-blur">
            <WalletIcon className="h-5 w-5" />
          </div>
        </div>

        <div className="relative mt-6 flex gap-2">
          <button
            onClick={() => setTopUp(true)}
            disabled={!topUpAvailable}
            className="shadow-glow flex flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white transition hover:bg-orange-600 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Add money
          </button>
          <button
            onClick={() => setWithdraw(true)}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
          >
            <ArrowUpRight className="h-4 w-4" /> Withdraw
          </button>
        </div>

        {!topUpAvailable && (
          <p className="relative mt-3 text-xs font-semibold text-white/70">
            Top-ups are paused right now. Your balance is safe and you can still spend it.
          </p>
        )}
      </div>

      {/* Stats row */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <StatCard label="Spent this month" value={formatNaira(wallet.spentThisMonthKobo)} />
        <StatCard label="Tips paid" value={formatNaira(wallet.tipsPaidKobo)} />
        <StatCard label="Errands" value={String(wallet.errandsThisMonth)} />
      </div>

      {/* Referral banner */}
      <div className="rounded-xl2 from-diaspora-from to-diaspora-to shadow-pop mt-4 flex items-center gap-3 bg-gradient-to-br p-4 text-white">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 backdrop-blur">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold">Get ₦500 for every friend</p>
          <p className="mt-0.5 text-xs text-white/80">Share your code — both earn on first order</p>
        </div>
        <button className="text-diaspora-from rounded-full bg-white px-3 py-1.5 text-xs font-bold">
          Share
        </button>
      </div>

      {/* Transactions */}
      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-ink text-lg font-bold">Transactions</h2>
        </div>
        <div className="scroll-x -mx-5 flex gap-2 px-5 pb-2 md:mx-0 md:px-0">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
                filter === f.id
                  ? 'bg-ink text-white'
                  : 'text-ink shadow-soft hover:bg-cream-100 bg-white',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="rounded-xl2 border-ink/10 mt-3 border-2 border-dashed bg-white/60 p-8 text-center">
            <p className="font-display text-ink text-base font-bold">
              {wallet.transactions.length === 0 ? 'Nothing here yet' : 'Nothing of that kind yet'}
            </p>
            <p className="text-ink-muted mt-1 text-sm">
              {wallet.transactions.length === 0
                ? 'Add money to your wallet and every movement will show up here.'
                : 'Try another filter.'}
            </p>
          </div>
        ) : (
          <ul className="mt-3 space-y-2 pb-6">
            {visible.map((t) => (
              <li key={t.id}>
                {/* A row is a button, not a link: the detail is a drawer so the
                    customer keeps their place in a list that can run to a
                    hundred rows. */}
                <button
                  type="button"
                  onClick={() => setDetail(t)}
                  aria-label={`${t.title}, ${t.credit ? 'received' : 'paid'} ${formatNaira(t.amountKobo)}`}
                  className="rounded-xl2 shadow-soft flex w-full items-center gap-3 bg-white p-4 text-left transition-transform active:scale-[0.99]"
                >
                <span
                  className={cn(
                    'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                    t.credit ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-600',
                  )}
                >
                  {t.credit ? (
                    <ArrowDownLeft className="h-4 w-4" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-ink truncate text-sm font-bold">{t.title}</p>
                  <p className="text-ink-muted truncate text-xs">
                    {t.subtitle} · {formatRelativeTime(t.at)}
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={cn(
                      'font-display text-sm font-bold',
                      t.credit ? 'text-emerald-600' : 'text-ink',
                    )}
                  >
                    {t.credit ? '+' : '−'} {formatNaira(t.amountKobo)}
                  </p>
                  {t.status !== 'completed' && (
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-500">
                      {t.status}
                    </p>
                  )}
                </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <TopUpDrawer open={topUp} onOpenChange={setTopUp} minTopUpKobo={minTopUpKobo} />

      <TransactionDrawer tx={detail} onOpenChange={(o) => !o && setDetail(null)} />

      {/* Withdraw — an honest empty state rather than a form that does nothing.
          Paying a customer out to a bank needs a payouts RPC that does not exist
          yet; it is nobody's slice in this build. See 06-FINDINGS.md. */}
      <Drawer
        open={withdraw}
        onOpenChange={setWithdraw}
        title="Withdraw to bank"
        description="Not available yet"
      >
        <div className="pt-2">
          <div className="rounded-xl2 bg-cream-100 p-5 text-center">
            <p className="text-ink-muted text-xs font-semibold uppercase tracking-wider">
              Available
            </p>
            <p className="font-display text-ink mt-1 text-3xl font-bold">
              {formatNaira(wallet.balanceKobo)}
            </p>
          </div>
          <p className="text-ink-muted mt-4 text-sm">
            Errand cannot pay a customer balance out to a bank account yet. Your money stays in your
            wallet and you can spend it on any order. If you need it back, message support and an
            admin will arrange it.
          </p>
        </div>
      </Drawer>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl2 shadow-soft bg-white p-3 text-center md:p-4">
      <p className="text-ink-muted text-[10.5px] font-semibold uppercase tracking-wider">{label}</p>
      <p className="font-display text-ink mt-0.5 text-sm font-bold md:text-base">{value}</p>
    </div>
  );
}
