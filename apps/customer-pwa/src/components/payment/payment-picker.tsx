'use client';

/**
 * How the customer pays — the real thing, read from the server.
 *
 * THREE RULES LIVE IN THIS COMPONENT.
 *
 *   Cash is a setting, not a decision. `runner.cash_enabled` ships false and
 *   turning it on takes two admins. While it is false the cash option is not
 *   rendered AT ALL — not greyed, not disabled, absent — because a disabled
 *   control is a promise that it could work. Nothing here hardcodes it either
 *   way and the option is not deleted: the day it is switched on, cash appears
 *   and the debt ledger behind it already works.
 *
 *   The wallet knows whether it can cover this order. A wallet that is short is
 *   shown as short, by exactly how much, with a way to fix it — not silently
 *   selectable until the Pay button refuses.
 *
 *   No card is ever typed here. Card and transfer send the customer to
 *   Paystack's hosted page. This app never sees a card number and there is
 *   deliberately nowhere in it to enter one.
 *
 * The config is loaded by this component rather than passed in, so the page
 * holding it can stay a client component — the same shape as the address picker
 * beside it.
 *
 * The surface is the rebuild's system: a heading and its rows, hairline on
 * cream, and the chosen row carrying an orange ring. The rows are the only
 * thing on checkout that is orange besides the button that pays.
 */
import { useCallback, useEffect, useState } from 'react';
import { Banknote, Check, CreditCard, Landmark, Plus, Wallet } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { IconTile } from '@/components/ui/icon-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import type { PaymentConfig, PaymentMethodId } from '@/lib/payments';

interface Props {
  selected: PaymentMethodId | null;
  /** Null when nothing the server would accept is available — the Pay button must refuse it. */
  onSelect: (method: PaymentMethodId | null) => void;
  /** The order total, so the wallet can say whether it covers it. Omit on a page with no cart yet. */
  totalKobo?: number;
  /** Called when the customer asks to top up, so the page can open its own drawer. */
  onTopUp?: () => void;
  /** Reports the loaded config upward — the Pay button needs the balance too. */
  onConfig?: (config: PaymentConfig) => void;
}

interface Option {
  id: PaymentMethodId;
  label: string;
  hint: string;
  icon: typeof Wallet;
  badge?: string;
  disabled?: boolean;
  /** The hint is money, so it gets `tabular-nums` and never wraps mid-figure. */
  hintIsMoney?: boolean;
}

export function PaymentPicker({ selected, onSelect, totalKobo, onTopUp, onConfig }: Props) {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const sb = createBrowserClient();
      const { data, error } = await sb.rpc('customer_payment_config');
      if (error || !data) throw error ?? new Error('no config');
      const c = data as Record<string, unknown>;
      const next: PaymentConfig = {
        walletEnabled: c.wallet_enabled === true,
        cardEnabled: c.card_enabled === true,
        cashEnabled: c.cash_enabled === true,
        minTopUpKobo: Number(c.min_topup_kobo ?? 50000),
        walletBalanceKobo: Number(c.wallet_balance_kobo ?? 0),
        hasWallet: c.has_wallet === true,
      };
      setConfig(next);
      onConfig?.(next);
    } catch {
      // Everything off. Offering a method the server will refuse is worse than
      // offering none, and cash must never appear because a read failed.
      setFailed(true);
      setConfig(null);
    }
  }, [onConfig]);

  useEffect(() => {
    void load();
  }, [load]);

  const shortfall =
    config && totalKobo !== undefined ? Math.max(0, totalKobo - config.walletBalanceKobo) : 0;
  const walletCovers = shortfall === 0;

  /**
   * Which methods the server would actually accept, in the order a customer
   * would want them. The wallet drops out the moment the total exceeds the
   * balance.
   */
  const usable: PaymentMethodId[] = [];
  if (config?.walletEnabled && walletCovers && config.walletBalanceKobo > 0) usable.push('wallet');
  if (config?.cardEnabled) usable.push('card', 'transfer');
  if (config?.cashEnabled) usable.push('cash');
  if (config?.walletEnabled && !usable.includes('wallet') && walletCovers) usable.push('wallet');

  const usableKey = usable.join(',');

  /**
   * Keep the selection valid, not just set once.
   *
   * The first pass runs before the cart has a price, when the wallet looks like
   * it covers everything because there is nothing to cover yet. The quote then
   * arrives and the wallet can be short — and a selection left pointing at a
   * method the server will refuse is a Pay button that looks ready and is not.
   * So this re-picks whenever the usable set changes, rather than only when the
   * selection is empty.
   */
  useEffect(() => {
    if (!config) return;
    const ok = usableKey ? usableKey.split(',') : [];
    if (selected && ok.includes(selected)) return;
    if (ok.length > 0) onSelect(ok[0] as PaymentMethodId);
    else onSelect(null);
  }, [config, selected, usableKey, onSelect]);

  if (failed) {
    return (
      <Section>
        <div className="border-ink/15 rounded-2xl border border-dashed p-4">
          <p className="text-body text-ink font-semibold">
            We could not load your payment options.
          </p>
          <p className="text-body-sm text-ink-muted mt-1">
            Nothing has been charged. Check your connection and try again.
          </p>
          <button
            onClick={() => void load()}
            className="text-body-sm mt-3 font-semibold text-orange-600 hover:text-orange-700"
          >
            Try again
          </button>
        </div>
      </Section>
    );
  }

  if (!config) {
    return (
      <Section>
        <div className="space-y-2" aria-busy="true" aria-label="Loading payment options">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white p-3"
            >
              <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      </Section>
    );
  }

  const options: Option[] = [];

  if (config.walletEnabled) {
    options.push({
      id: 'wallet',
      label: 'Errand wallet',
      hint: walletCovers
        ? `${formatNaira(config.walletBalanceKobo)} available`
        : `${formatNaira(config.walletBalanceKobo)} — ${formatNaira(shortfall)} short`,
      icon: Wallet,
      badge: walletCovers ? 'Instant' : undefined,
      disabled: !walletCovers,
      hintIsMoney: true,
    });
  }
  if (config.cardEnabled) {
    options.push({
      id: 'card',
      label: 'Card',
      hint: 'Pay on Paystack’s page',
      icon: CreditCard,
    });
    options.push({
      id: 'transfer',
      label: 'Bank transfer',
      hint: 'From your bank app',
      icon: Landmark,
    });
  }
  // Only when the setting says so. See the note at the top of this file.
  if (config.cashEnabled) {
    options.push({
      id: 'cash',
      label: 'Cash on delivery',
      hint: 'Pay your runner at the door',
      icon: Banknote,
    });
  }

  return (
    <Section>
      {options.length === 0 ? (
        <div className="border-ink/15 rounded-2xl border border-dashed p-4">
          <p className="text-body text-ink font-semibold">
            No payment method is available right now.
          </p>
          <p className="text-body-sm text-ink-muted mt-1">
            Errand has paused payments. Nothing has been charged — please try again shortly.
          </p>
        </div>
      ) : (
        <div role="radiogroup" aria-label="Payment method" className="space-y-2">
          {options.map((p) => {
            const active = selected === p.id && !p.disabled;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                onClick={() => !p.disabled && onSelect(p.id)}
                aria-checked={active}
                aria-disabled={p.disabled ? true : undefined}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition',
                  p.disabled
                    ? 'border-ink/5 bg-cream-100/60 cursor-not-allowed opacity-70'
                    : active
                      ? 'border-orange-500 bg-orange-50/60 ring-1 ring-orange-500'
                      : 'border-ink/5 hover:bg-cream-100 bg-white',
                )}
              >
                <IconTile
                  icon={p.icon}
                  size="md"
                  tint={active ? 'bg-white' : 'bg-cream-100'}
                  iconClass={active ? 'text-orange-600' : 'text-ink-muted'}
                />
                {/* The badge sits beside the label, not out on the right: at
                    360px a badge and a check on the right leave 130px for the
                    hint, and "₦37,935 available" wrapped. */}
                <div className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-display text-display-sm text-ink font-bold">
                      {p.label}
                    </span>
                    {p.badge && (
                      <span className="bg-ink/5 text-caption text-ink-muted shrink-0 rounded-full px-2 py-0.5 font-bold">
                        {p.badge}
                      </span>
                    )}
                  </span>
                  <p
                    className={cn(
                      'text-body-sm mt-0.5',
                      p.hintIsMoney && 'tabular-nums',
                      p.disabled ? 'font-semibold text-orange-700' : 'text-ink-muted',
                    )}
                  >
                    {p.hint}
                  </p>
                </div>
                {/* The mark is always there, empty or filled: a row that grows
                    a 24px check only once you pick it reflows its own hint
                    onto a second line as you tap it. */}
                <span
                  className={cn(
                    'grid h-6 w-6 shrink-0 place-items-center rounded-full',
                    active ? 'bg-orange-500 text-white' : 'border-ink/15 border',
                  )}
                >
                  {active && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {config.walletEnabled && onTopUp && (
        <button
          type="button"
          onClick={onTopUp}
          className="text-body-sm mt-3 inline-flex items-center gap-1.5 font-semibold text-orange-600 hover:text-orange-700"
        >
          <Plus className="h-4 w-4" />
          {shortfall > 0
            ? `Add ${formatNaira(shortfall)} to your wallet`
            : 'Add money to your wallet'}
        </button>
      )}
    </Section>
  );
}

/** A heading and its rows — not a card. See docs/customer-build/01-DESIGN.md. */
function Section({ children }: { children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-display-md text-ink mb-3 font-bold">Payment method</h2>
      {children}
    </section>
  );
}
