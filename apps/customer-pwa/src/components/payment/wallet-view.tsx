'use client';

/**
 * The wallet, on real rows.
 *
 * The balance, the month summary and every transaction are the customer's own
 * `wallets` row and `wallet_transactions`, read under RLS by the page that
 * renders this. Nothing here is a fixture.
 *
 * The referral banner that used to sit under the stats is gone. Referral codes
 * exist, but only 15 of 40 customers hold one and this view had no way to know
 * which — so it promised ₦500 to everyone, over a "Share" button wired to
 * nothing, next to a real balance. The profile now shows a customer's real
 * code when they have one, and nothing when they do not (05-FINDINGS, Phase 5).
 *
 * Transactions are grouped by day, so a ledger that runs to a hundred rows
 * still reads as "today, yesterday, last Tuesday" rather than one long list.
 * The two drawers — top-up and transaction detail — are untouched.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet as WalletIcon } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { TopUpDrawer } from '@/components/payment/top-up-drawer';
import { STATUS_COPY, TransactionDrawer } from '@/components/payment/transaction-drawer';
import { formatNaira, formatTime } from '@/lib/format';
import { businessTimeZone } from '@/lib/time-zone';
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

/** `2026-09-14` in Lagos, so a row at 00:30 Lagos time lands on the right day. */
function dayKey(at: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone() }).format(new Date(at));
}

function dayLabel(key: string): string {
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: businessTimeZone(),
  }).format(new Date(`${key}T12:00:00`));
}

export function WalletViewClient({ wallet, minTopUpKobo, topUpAvailable }: Props) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [topUp, setTopUp] = useState(false);
  /** The transaction whose detail drawer is open, or null. */
  const [detail, setDetail] = useState<WalletTx | null>(null);
  const [withdraw, setWithdraw] = useState(false);

  const visible =
    filter === 'all' ? wallet.transactions : wallet.transactions.filter((t) => t.kind === filter);

  const days = useMemo(() => {
    const groups = new Map<string, WalletTx[]>();
    for (const t of visible) {
      const key = dayKey(t.at);
      const list = groups.get(key);
      if (list) list.push(t);
      else groups.set(key, [t]);
    }
    return [...groups.entries()];
  }, [visible]);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      {/* The balance card is the title on a phone — but `hidden` took the
          only `h1` out of the document with it, so the page began at "2.
          Transactions" for anything reading the outline. `sr-only` keeps the
          design and gives the page back its heading. */}
      <div className="sr-only md:not-sr-only md:mb-6 md:block">
        <h1 className="font-display text-display-xl-lg text-ink font-bold">Wallet</h1>
        <p className="text-body text-ink-muted mt-1">
          Your Errand balance, and every movement of it
        </p>
      </div>

      {/* Balance */}
      <div className="rounded-xl2 border-ink/5 border bg-white p-5 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow text-ink-muted">Errand balance</p>
            <p className="font-display text-display-xl md:text-display-xl-lg text-ink mt-1.5 font-bold tabular-nums">
              {formatNaira(wallet.balanceKobo)}
            </p>
          </div>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">
            <WalletIcon className="h-5 w-5" />
          </span>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => setTopUp(true)}
            disabled={!topUpAvailable}
            className="text-body shadow-glow flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-orange-500 font-bold text-white transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} /> Add money
          </button>
          <button
            type="button"
            onClick={() => setWithdraw(true)}
            className="border-ink/10 bg-cream-100 text-body text-ink flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl border font-bold transition active:scale-[0.98]"
          >
            <ArrowUpRight className="h-4 w-4" strokeWidth={2.5} /> Withdraw
          </button>
        </div>

        {!topUpAvailable && (
          <p className="text-body-sm text-ink-muted mt-3">
            Top-ups are paused right now. Your balance is safe and you can still spend it.
          </p>
        )}
      </div>

      {/* This month */}
      <div className="divide-ink/5 border-ink/5 mt-3 grid grid-cols-3 divide-x rounded-2xl border bg-white">
        <Stat label="Spent this month" value={formatNaira(wallet.spentThisMonthKobo)} />
        <Stat label="Tips paid" value={formatNaira(wallet.tipsPaidKobo)} />
        <Stat label="Errands" value={String(wallet.errandsThisMonth)} />
      </div>

      {/* Transactions */}
      <section className="mt-8">
        <h2 className="font-display text-display-lg text-ink font-bold">Transactions</h2>
        {/* A ledger with nothing in it has nothing to filter, and five chips
            over "Nothing here yet" are five controls that do nothing. */}
        {wallet.transactions.length > 0 && (
          <div className="scroll-x -mx-5 mt-3 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={cn(
                  'text-body-sm inline-flex h-10 shrink-0 items-center rounded-full border px-3.5 font-semibold transition active:scale-95',
                  filter === f.id
                    ? 'border-ink bg-ink text-white'
                    : 'border-ink/10 text-ink-soft bg-white',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="border-ink/5 mt-4 rounded-2xl border bg-white p-8 text-center">
            <p className="font-display text-display-md text-ink font-bold">
              {wallet.transactions.length === 0 ? 'Nothing here yet' : 'Nothing of that kind yet'}
            </p>
            <p className="text-body-sm text-ink-muted mt-1">
              {wallet.transactions.length === 0
                ? 'Add money to your wallet and every movement will show up here.'
                : 'Try another filter.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-5 pb-6">
            {days.map(([key, rows]) => (
              <div key={key}>
                <p className="eyebrow text-ink-muted mb-2">{dayLabel(key)}</p>
                <ul className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
                  {rows.map((t) => (
                    <li key={t.id}>
                      {/* A row is a button, not a link: the detail is a drawer
                          so the customer keeps their place in the list. */}
                      <button
                        type="button"
                        onClick={() => setDetail(t)}
                        aria-label={`${t.title}, ${t.credit ? 'received' : 'paid'} ${formatNaira(t.amountKobo)}`}
                        className="active:bg-cream-100 flex w-full items-center gap-3 px-4 py-3 text-left transition"
                      >
                        <span
                          className={cn(
                            'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                            t.credit ? 'bg-emerald-50 text-emerald-600' : 'bg-cream-100 text-ink',
                          )}
                        >
                          {t.credit ? (
                            <ArrowDownLeft className="h-4 w-4" strokeWidth={2.25} />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" strokeWidth={2.25} />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-body text-ink truncate font-medium">{t.title}</p>
                          {/* Time first: the rows are already grouped under a
                              day, and the thing that has to be allowed to
                              truncate is the provider's reference, not the
                              clock — "T729308790W212 · 15…" lost the only half
                              a customer reads. */}
                          <p className="text-caption text-ink-muted truncate tabular-nums">
                            {formatTime(t.at)}
                            {t.subtitle ? ` · ${t.subtitle}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              'font-display text-display-sm font-semibold tabular-nums',
                              t.credit ? 'text-emerald-600' : 'text-ink',
                            )}
                          >
                            {t.credit ? '+' : '−'}
                            {formatNaira(t.amountKobo)}
                          </p>
                          {t.status !== 'completed' && (
                            <p className={cn('eyebrow', STATUS_COPY[t.status].rowTone)}>
                              {STATUS_COPY[t.status].short}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <TopUpDrawer open={topUp} onOpenChange={setTopUp} minTopUpKobo={minTopUpKobo} />

      <TransactionDrawer tx={detail} onOpenChange={(o) => !o && setDetail(null)} />

      {/* Withdraw — an honest empty state rather than a form that does nothing.
          Paying a customer out to a bank needs a payouts RPC that does not exist
          yet; it is nobody's slice in this build. */}
      <Drawer
        open={withdraw}
        onOpenChange={setWithdraw}
        title="Withdraw to bank"
        description="Not available yet"
      >
        <div className="pt-2">
          <div className="bg-cream-100 rounded-2xl p-5 text-center">
            <p className="eyebrow text-ink-muted">Available</p>
            <p className="font-display text-display-xl text-ink mt-1 font-bold tabular-nums">
              {formatNaira(wallet.balanceKobo)}
            </p>
          </div>
          <p className="text-body-sm text-ink-muted mt-4">
            Errand cannot pay a customer balance out to a bank account yet. Your money stays in your
            wallet and you can spend it on any order. If you need it back,{' '}
            <Link
              href={'/support' as Route}
              onClick={() => setWithdraw(false)}
              className="font-semibold text-orange-600 underline underline-offset-2 hover:text-orange-700"
            >
              message support
            </Link>{' '}
            and an admin will arrange it.
          </p>
        </div>
      </Drawer>
    </div>
  );
}

/**
 * `justify-between` in a stretched grid cell, so the three figures share a
 * baseline. "Spent this month" is the only label of the three that wraps — two
 * lines at 360px and three at 320 — and with the numbers sitting directly under
 * their own labels the row read as a staircase.
 */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex h-full flex-col justify-between px-3 py-3 text-center md:py-4">
      <p className="eyebrow text-ink-muted">{label}</p>
      {/* Belt and braces on the narrowest column in the app: "Spent this
          month" is 82px wide at 320px, and a figure that wraps away from its
          naira sign reads as a typo. `formatNaira` now joins them with U+202F
          and cannot break there (06-REQUESTS, answered); this holds if the
          separator is ever revisited. */}
      <p className="font-display text-display-md text-ink mt-1 whitespace-nowrap font-bold tabular-nums">
        {value}
      </p>
    </div>
  );
}
