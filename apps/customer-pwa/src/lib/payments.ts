/**
 * Reading the customer's money, server-side.
 *
 * Every read here is wrapped in React `cache()`, which is the convention across
 * the platform: one request renders a layout and a page that both want the
 * balance, and the cache collapses that into one round trip. It lives for one
 * request, so there is nothing to invalidate and nothing can go stale — there
 * is deliberately no data cache in front of a wallet balance.
 *
 * There is no service-role key in this app. Everything below runs as the
 * signed-in customer: `wallets`, `wallet_transactions` and `payment_intents`
 * each carry a self-read RLS policy (20260905000008:153), so a customer reads
 * their own rows and no query here can return anybody else's.
 */
import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';

export type PaymentMethodId = 'wallet' | 'card' | 'transfer' | 'cash';

export interface PaymentConfig {
  walletEnabled: boolean;
  cardEnabled: boolean;
  /** From `runner.cash_enabled`, which ships false. When false, cash is not rendered at all. */
  cashEnabled: boolean;
  minTopUpKobo: number;
  walletBalanceKobo: number;
  /** False only when the profile has somehow never had a wallet row created. */
  hasWallet: boolean;
}

const FALLBACK: PaymentConfig = {
  walletEnabled: false,
  cardEnabled: false,
  cashEnabled: false,
  minTopUpKobo: 50000,
  walletBalanceKobo: 0,
  hasWallet: false,
};

/**
 * What checkout may render. A failed read falls back to everything OFF rather
 * than everything on: offering a payment method the server will refuse is worse
 * than offering none, and cash in particular must never appear because a read
 * failed.
 */
export const getPaymentConfig = cache(async function getPaymentConfig(): Promise<PaymentConfig> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('customer_payment_config');
  if (error || !data) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[payments] customer_payment_config failed:', error?.message);
    }
    return FALLBACK;
  }
  const c = data as Record<string, unknown>;
  return {
    walletEnabled: c.wallet_enabled === true,
    cardEnabled: c.card_enabled === true,
    cashEnabled: c.cash_enabled === true,
    minTopUpKobo: Number(c.min_topup_kobo ?? 50000),
    walletBalanceKobo: Number(c.wallet_balance_kobo ?? 0),
    hasWallet: c.has_wallet === true,
  };
});

export type WalletTxKind = 'fund' | 'spend' | 'tip' | 'refund' | 'referral_credit' | 'other';

export interface WalletTx {
  id: string;
  kind: WalletTxKind;
  title: string;
  subtitle: string;
  amountKobo: number;
  credit: boolean;
  at: string;
  status: 'completed' | 'pending' | 'failed' | 'reversed';
  orderRef: string | null;
  /** Set when the movement belongs to an order, so the detail drawer can link
   *  straight to it. Null for a top-up or a referral credit, which have no
   *  order behind them. */
  orderId: string | null;
  /** The vendor-facing note the ledger row carries, kept raw for the drawer.
   *  `subtitle` is a shortened version for the row; this is what was written. */
  note: string | null;
}

export interface WalletView {
  balanceKobo: number;
  spentThisMonthKobo: number;
  tipsPaidKobo: number;
  errandsThisMonth: number;
  transactions: WalletTx[];
}

const EMPTY_WALLET: WalletView = {
  balanceKobo: 0,
  spentThisMonthKobo: 0,
  tipsPaidKobo: 0,
  errandsThisMonth: 0,
  transactions: [],
};

/**
 * The wallet page: the balance, the month's summary and the ledger.
 *
 * The month figures are computed here from the rows rather than by a second
 * round trip, because they are three sums over the same list the page is
 * already fetching and a separate aggregate could disagree with what is on
 * screen underneath it.
 */
export const getWallet = cache(async function getWallet(limit = 40): Promise<WalletView> {
  const sb = await createServerClient();
  const [{ data: walletRow }, { data: rows, error }] = await Promise.all([
    sb.from('wallets').select('balance_kobo').maybeSingle(),
    sb
      .from('wallet_transactions')
      .select(
        'id, type, status, amount_kobo, direction, created_at, note, related_order_id, orders(ref, status)',
      )
      .order('created_at', { ascending: false })
      .limit(limit),
  ]);

  if (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[payments] wallet_transactions read failed:', error.message);
    }
    return { ...EMPTY_WALLET, balanceKobo: Number(walletRow?.balance_kobo ?? 0) };
  }

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  let spent = 0;
  let tips = 0;
  const errandIds = new Set<string>();

  const transactions: WalletTx[] = (rows ?? []).map((r) => {
    const row = r as unknown as {
      id: string;
      type: string;
      status: WalletTx['status'];
      amount_kobo: number;
      direction: string;
      created_at: string;
      note: string | null;
      related_order_id: string | null;
      orders: { ref: string; status: string } | { ref: string; status: string }[] | null;
    };
    const order = Array.isArray(row.orders) ? (row.orders[0] ?? null) : row.orders;
    const credit = row.direction === '+';
    const inMonth = new Date(row.created_at) >= monthStart && row.status === 'completed';
    if (inMonth && row.type === 'spend') {
      spent += row.amount_kobo;
      if (row.related_order_id) errandIds.add(row.related_order_id);
    }
    if (inMonth && row.type === 'tip') tips += row.amount_kobo;

    const title = titleFor(row.type, row.note, order?.ref ?? null);
    return {
      id: row.id,
      kind: kindOf(row.type),
      title,
      subtitle: secondLine(title, order?.ref ?? null, row.note),
      amountKobo: row.amount_kobo,
      credit,
      at: row.created_at,
      status: row.status,
      orderRef: order?.ref ?? null,
      orderId: row.related_order_id,
      note: row.note,
    };
  });

  return {
    balanceKobo: Number(walletRow?.balance_kobo ?? 0),
    spentThisMonthKobo: spent,
    tipsPaidKobo: tips,
    errandsThisMonth: errandIds.size,
    transactions,
  };
});

function kindOf(type: string): WalletTxKind {
  switch (type) {
    case 'fund':
    case 'spend':
    case 'tip':
    case 'refund':
    case 'referral_credit':
      return type;
    default:
      return 'other';
  }
}

function titleFor(type: string, note: string | null, orderRef: string | null): string {
  switch (type) {
    case 'fund':
      return 'Wallet top-up';
    case 'spend':
      return orderRef ? `Order ${orderRef}` : 'Errand';
    case 'tip':
      // "Runner" is the schema's word for them; a customer is told "rider"
      // everywhere else in this app, including in the drawer this row opens.
      return 'Tip to your rider';
    case 'refund':
      // The order goes on the second line rather than into the title, which
      // otherwise repeats the reference the line below it already carries.
      return 'Refund';
    case 'referral_credit':
      return 'Referral bonus';
    case 'adjustment':
      return note?.trim() || 'Adjustment by Errand';
    default:
      return note?.trim() || 'Wallet movement';
  }
}

/**
 * The row's second line, and only when it says something the first does not.
 *
 * Every order payment used to read "Order E14079" over "Order E14079 · 15:46",
 * and every top-up "Wallet top-up" over "Wallet top-up T72930871 · 15:52" —
 * the ledger's note begins with the same words the title is made of, so the
 * line that was meant to add the detail mostly restated the heading. What is
 * left after the repetition comes out is the useful half: the provider's
 * reference on a top-up, the order on a refund or a tip, nothing at all on a
 * payment, where the time is the only new fact.
 */
function secondLine(title: string, orderRef: string | null, note: string | null): string {
  let line = orderRef ? `Order ${orderRef}` : (note?.trim() ?? '');
  if (!line) return '';
  if (title.startsWith(line)) return '';
  if (line.startsWith(title)) line = line.slice(title.length).trim();
  return line;
}
