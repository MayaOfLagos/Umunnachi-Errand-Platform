/**
 * The wallet page. A server component that reads the customer's own rows under
 * RLS and hands them to the view — there is deliberately no data cache in front
 * of a balance, so what is on screen is what the database said this request.
 */
import type { Metadata } from 'next';
import { requireUser } from '@errand/api-client/server';
import { WalletViewClient } from '@/components/payment/wallet-view';
import { getPaymentConfig, getWallet } from '@/lib/payments';

export const metadata: Metadata = {
  title: 'Wallet · Errand',
  description: 'Your Errand balance, top-ups and every movement of your money.',
};

export const dynamic = 'force-dynamic';

export default async function WalletPage() {
  await requireUser();
  const [wallet, config] = await Promise.all([getWallet(), getPaymentConfig()]);

  return (
    <WalletViewClient
      wallet={wallet}
      minTopUpKobo={config.minTopUpKobo}
      topUpAvailable={config.cardEnabled}
    />
  );
}
