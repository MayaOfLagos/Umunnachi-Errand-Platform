import { WalletIcon } from 'lucide-react';
import { PageHeader } from '@/components/oso/page-header';
import { EmptyState } from '@/components/oso/states';

/**
 * PLACEHOLDER — @Ifeanyi owns this route (`02-GUIDELINES.md` §2).
 *
 * It exists because `typedRoutes` is on: the footer nav cannot type a link to a
 * route that has no page, so the four tabs need four files before the shell
 * compiles. Overwrite the whole thing — there is nothing here to preserve, and
 * "theirs" is always the right side of a conflict on this file.
 */
export default function WalletPage() {
  return (
    <>
      <PageHeader
        title="Wallet"
        description="Your balance, what is available, and payouts to your bank."
      />
      <EmptyState
        icon={WalletIcon}
        title="Wallet is not built yet"
        description="@Ifeanyi owns this screen. The Ọsọ kit it will be built from is in components/oso."
      />
    </>
  );
}
