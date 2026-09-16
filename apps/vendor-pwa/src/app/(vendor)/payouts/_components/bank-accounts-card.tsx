'use client';

import * as React from 'react';
import type { Database } from '@errand/db-types';
import { LandmarkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { EmptyState } from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import {
  Card,
  CardActions,
  CardHeader,
  CardMeta,
  CardTitle,
  Rows,
} from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { formatBankAccount } from '@/lib/providers/paystack';
import type { SupportLinks } from '@/lib/support';
import { removeBankAccount, setDefaultBankAccount } from '../_lib/actions';
import { AddBankDialog } from './add-bank-dialog';

export type BankAccountRow = Database['public']['Tables']['vendor_bank_accounts']['Row'];

export function BankAccountsCard({
  accounts,
  support,
}: {
  accounts: BankAccountRow[];
  support: SupportLinks;
}) {
  const hasDefault = accounts.some((a) => a.is_default);
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  async function handleSetDefault(id: string) {
    setPendingId(id);
    const r = await setDefaultBankAccount({ id });
    setPendingId(null);
    if (!r.ok) toast.error('Could not set that as default', { description: r.error });
    else toast.success('Default account updated');
  }

  return (
    <Card as="section">
      <CardHeader>
        <div>
          <CardTitle>Bank accounts</CardTitle>
          <CardMeta>Payouts go to your default, verified account</CardMeta>
        </div>
        <CardActions>
          <AddBankDialog hasDefault={hasDefault} support={support} />
        </CardActions>
      </CardHeader>
      {accounts.length === 0 ? (
        <EmptyState
          variant="inline"
          size="sm"
          icon={LandmarkIcon}
          title="No bank account yet"
          description="Add one to start requesting payouts."
        />
      ) : (
        <Rows>
          {accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3">
              <span className="rounded-control bg-surface-2 text-text-muted grid size-9 shrink-0 place-items-center">
                <LandmarkIcon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">
                  {formatBankAccount(a.bank_name, a.account_last4)}
                </p>
                <p className="text-text-muted truncate text-[12px]">
                  {a.account_name ?? 'Name not verified yet'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {a.is_default && <StatusBadge tone="accent">Default</StatusBadge>}
                <StatusBadge tone={a.verified ? 'good' : 'warn'} dot>
                  {a.verified ? 'Verified' : 'Unverified'}
                </StatusBadge>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {a.verified && !a.is_default && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pendingId === a.id}
                    onClick={() => handleSetDefault(a.id)}
                  >
                    Set default
                  </Button>
                )}
                <ConfirmDialog
                  trigger={
                    <Button variant="outline" size="sm">
                      Remove
                    </Button>
                  }
                  variant="destructive"
                  title="Remove this account?"
                  description={
                    a.is_default
                      ? 'This is your default account. You will need to add or choose another before your next payout.'
                      : "You won't be able to receive payouts to it until you add it again."
                  }
                  confirmLabel="Remove account"
                  onConfirm={() => removeBankAccount({ id: a.id })}
                  successToast={{ title: 'Bank account removed' }}
                />
              </div>
            </div>
          ))}
        </Rows>
      )}
    </Card>
  );
}
