'use client';

import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Gift,
  Landmark,
  Plus,
  RefreshCcw,
  Wallet as WalletIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { Input } from '@/components/ui/input';
import { transactions, wallet, type TxType, savedPaymentMethods } from '@/data/wallet';
import { formatNaira, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const filters: { id: 'all' | TxType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'spend', label: 'Errands' },
  { id: 'fund', label: 'Top-ups' },
  { id: 'tip', label: 'Tips' },
  { id: 'refund', label: 'Refunds' },
];

const quickAmounts = [100000, 200000, 500000, 1000000];

export default function WalletPage() {
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');
  const [topUp, setTopUp] = useState(false);
  const [withdraw, setWithdraw] = useState(false);
  const [amount, setAmount] = useState('');

  const visible = filter === 'all' ? transactions : transactions.filter((t) => t.type === filter);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 hidden md:block">
        <h1 className="font-display text-3xl font-bold text-ink">Wallet</h1>
        <p className="mt-1 text-ink-muted">Manage your Errand balance</p>
      </div>

      {/* Balance card */}
      <div className="relative overflow-hidden rounded-xl2 bg-gradient-to-br from-ink to-ink-soft p-6 text-white shadow-float md:p-8">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-orange-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-10 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl" />

        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Errand balance
            </p>
            <p className="mt-2 font-display text-4xl font-bold md:text-5xl">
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
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white shadow-glow transition hover:bg-orange-600 active:scale-[0.98]"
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
      </div>

      {/* Stats row */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <StatCard label="Spent this month" value={formatNaira(wallet.spentThisMonthKobo)} />
        <StatCard label="Tips paid" value={formatNaira(wallet.tipsPaidKobo)} />
        <StatCard label="Errands" value={String(wallet.errandsThisMonth)} />
      </div>

      {/* Referral banner */}
      <div className="mt-4 flex items-center gap-3 rounded-xl2 bg-gradient-to-br from-diaspora-from to-diaspora-to p-4 text-white shadow-pop">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 backdrop-blur">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold">Get ₦500 for every friend</p>
          <p className="mt-0.5 text-xs text-white/80">Share your code — both earn on first order</p>
        </div>
        <button className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-diaspora-from">
          Share
        </button>
      </div>

      {/* Transactions */}
      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink">Transactions</h2>
        </div>
        <div className="scroll-x -mx-5 flex gap-2 px-5 pb-2 md:mx-0 md:px-0">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
                filter === f.id
                  ? 'bg-ink text-white'
                  : 'bg-white text-ink shadow-soft hover:bg-cream-100',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <ul className="mt-3 space-y-2 pb-6">
          {visible.map((t) => {
            const isCredit = t.type === 'fund' || t.type === 'refund' || t.type === 'referral';
            return (
              <li
                key={t.id}
                className="flex items-center gap-3 rounded-xl2 bg-white p-4 shadow-soft"
              >
                <span
                  className={cn(
                    'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                    isCredit ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-600',
                  )}
                >
                  {isCredit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-ink">{t.title}</p>
                  <p className="truncate text-xs text-ink-muted">
                    {t.subtitle} · {formatRelativeTime(t.at)}
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={cn(
                      'font-display text-sm font-bold',
                      isCredit ? 'text-emerald-600' : 'text-ink',
                    )}
                  >
                    {isCredit ? '+' : '−'} {formatNaira(t.amountKobo)}
                  </p>
                  {t.status !== 'completed' && (
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-500">
                      {t.status}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Top-up drawer */}
      <Drawer
        open={topUp}
        onOpenChange={setTopUp}
        title="Add money"
        description="Fund your Errand wallet"
      >
        <div className="pt-2">
          <div className="rounded-xl2 bg-cream-100 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              How much?
            </p>
            <div className="mt-1 flex items-baseline justify-center gap-1">
              <span className="font-display text-2xl font-bold text-ink-faint">₦</span>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                inputMode="numeric"
                autoFocus
                className="min-w-0 w-40 bg-transparent text-center font-display text-4xl font-bold text-ink placeholder:text-ink-faint focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {quickAmounts.map((n) => (
              <button
                key={n}
                onClick={() => setAmount(String(n / 100))}
                className="rounded-xl bg-white py-2.5 text-sm font-bold text-ink shadow-soft transition hover:bg-cream-100"
              >
                {formatNaira(n)}
              </button>
            ))}
          </div>

          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Payment method
          </p>
          <div className="mt-2 space-y-2">
            {savedPaymentMethods.map((pm) => (
              <div
                key={pm.id}
                className="flex items-center gap-3 rounded-xl border-2 border-orange-500 bg-orange-50/40 p-3"
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-ink shadow-soft">
                  <Landmark className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ink">{pm.label}</p>
                  <p className="text-xs text-ink-muted">•••• {pm.last4}</p>
                </div>
                {pm.default && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-orange-500">
                    Default
                  </span>
                )}
              </div>
            ))}
          </div>

          <Button
            className="mt-6 w-full"
            size="lg"
            onClick={() => {
              setTopUp(false);
              setAmount('');
            }}
          >
            <Check className="h-4 w-4" /> Fund wallet · {amount ? `₦${amount}` : '₦0'}
          </Button>
        </div>
      </Drawer>

      {/* Withdraw drawer */}
      <Drawer
        open={withdraw}
        onOpenChange={setWithdraw}
        title="Withdraw to bank"
        description="Funds arrive within 5 minutes"
      >
        <div className="pt-2">
          <div className="rounded-xl2 bg-cream-100 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Available · {formatNaira(wallet.balanceKobo)}
            </p>
            <div className="mt-1 flex items-baseline justify-center gap-1">
              <span className="font-display text-2xl font-bold text-ink-faint">₦</span>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                inputMode="numeric"
                autoFocus
                className="min-w-0 w-40 bg-transparent text-center font-display text-4xl font-bold text-ink placeholder:text-ink-faint focus:outline-none"
              />
            </div>
          </div>

          <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Withdraw to
          </p>
          <div className="mt-2 space-y-2">
            <div className="flex items-center gap-3 rounded-xl border-2 border-orange-500 bg-orange-50/40 p-3">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-ink shadow-soft">
                <Landmark className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ink">GTBank · Savings</p>
                <p className="text-xs text-ink-muted">•••• 4291</p>
              </div>
            </div>
            <button className="flex w-full items-center gap-2 rounded-xl border-2 border-dashed border-ink/15 p-3 text-sm font-semibold text-orange-500 hover:border-orange-500">
              <Plus className="h-4 w-4" /> Add new bank account
            </button>
          </div>

          <Input
            className="mt-4"
            placeholder="Optional note"
            leftIcon={<RefreshCcw className="h-4 w-4" />}
          />

          <Button
            className="mt-6 w-full"
            size="lg"
            onClick={() => {
              setWithdraw(false);
              setAmount('');
            }}
          >
            <ArrowUpRight className="h-4 w-4" /> Withdraw {amount ? `₦${amount}` : '₦0'}
          </Button>
        </div>
      </Drawer>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl2 bg-white p-3 text-center shadow-soft md:p-4">
      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </p>
      <p className="mt-0.5 font-display text-sm font-bold text-ink md:text-base">{value}</p>
    </div>
  );
}
