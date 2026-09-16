'use client';

import * as React from 'react';
import type { Database } from '@errand/db-types';
import { LandmarkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { EmptyState } from '@/components/oso/states';
import { Card, CardActions, CardHeader, CardMeta, CardTitle, Rows } from '@/components/oso/surface';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';
import { formatBankAccount } from '@/lib/providers/paystack';
import type { SupportLinks } from '@/lib/support';
import { removeBankAccount, setDefaultBankAccount } from '../_lib/actions';
import { AddBankDrawer } from './add-bank-drawer';

export type BankAccountRow = Database['public']['Tables']['runner_bank_accounts']['Row'];

/**
 * A small quiet/go pill, matching `@/components/oso/status-pill`'s visual
 * language without adding a "bank account" `StatusKind` there — that file is
 * Chinelo's and a one-off badge for two rows on this page is not worth a
 * shared kind.
 */
function Pill({ tone, children }: { tone: 'quiet' | 'go'; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-pill inline-flex items-center whitespace-nowrap px-2.5 py-1 text-[13px] font-semibold',
        tone === 'go' ? 'bg-go-wash text-go-ink' : 'bg-panel-2 text-ink-2',
      )}
    >
      {children}
    </span>
  );
}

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
      <CardHeader className="flex-col items-stretch sm:flex-row sm:items-start">
        <div>
          <CardTitle>Bank accounts</CardTitle>
          <CardMeta>Payouts go to your default, verified account</CardMeta>
        </div>
        <CardActions>
          <AddBankDrawer hasDefault={hasDefault} support={support} />
        </CardActions>
      </CardHeader>

      {accounts.length === 0 ? (
        <EmptyState
          variant="inline"
          icon={LandmarkIcon}
          title="No bank account yet"
          description="Add one to start requesting payouts."
        />
      ) : (
        <Rows>
          {accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3">
              <span className="rounded-control bg-panel-2 text-ink-2 grid size-9 shrink-0 place-items-center">
                <LandmarkIcon className="size-4" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ink truncate text-[15px] font-medium">
                  {formatBankAccount(a.bank_name, a.account_last4)}
                </p>
                <p className="text-ink-3 truncate text-[13px]">
                  {a.account_name ?? 'Name not verified yet'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {a.is_default && <Pill tone="quiet">Default</Pill>}
                <Pill tone={a.verified ? 'go' : 'quiet'}>
                  {a.verified ? 'Verified' : 'Unverified'}
                </Pill>
              </div>
              <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                {a.verified && !a.is_default && (
                  <Button
                    variant="outline"
                    disabled={pendingId === a.id}
                    onClick={() => handleSetDefault(a.id)}
                  >
                    Set default
                  </Button>
                )}
                <ConfirmDrawer
                  trigger={<Button variant="outline">Remove</Button>}
                  title="Remove this account?"
                  description={
                    a.is_default
                      ? 'This is your default account. Add or choose another before your next payout.'
                      : "You won't be able to receive payouts to it until you add it again."
                  }
                  confirmLabel="Yes, remove this account"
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
