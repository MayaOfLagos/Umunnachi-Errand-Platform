'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { FlagIcon, FlagOffIcon, XCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { getReferralChain } from '../_lib/actions';
import { referralFlagMeta } from '../_lib/flags';
import type { ReferralRow } from '../_lib/queries';
import { rewardStatusMeta } from '../_lib/reward-status';
import { ReferralFlagBadges } from './referral-flag-badges';

export interface ReferralSheetProps {
  row: ReferralRow;
  close: () => void;
  onFlag: (row: ReferralRow) => void;
  onClearFlags: (row: ReferralRow) => void;
  onVoidReward: (row: ReferralRow) => void;
}

interface ChainState {
  referrerWasReferredBy: ReferralRow | null;
  inviteeHasReferred: ReferralRow[];
}

interface TimelineEvent {
  at: string;
  label: string;
  detail?: React.ReactNode;
}

function buildTimeline(row: ReferralRow): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  if (row.created_at) events.push({ at: row.created_at, label: 'Referral created' });
  if (row.invitee_first_order_at) {
    events.push({
      at: row.invitee_first_order_at,
      label: 'First order placed',
      detail: row.invitee_first_order_ref ? (
        <Link
          href={`/orders/${row.invitee_first_order_id}` as Route}
          className="text-primary hover:underline"
        >
          #{row.invitee_first_order_ref}
        </Link>
      ) : undefined,
    });
  }
  if (row.flagged_at) events.push({ at: row.flagged_at, label: 'Flagged for review' });
  if (row.rewarded_at) {
    events.push({
      at: row.rewarded_at,
      label: 'Reward paid',
      detail: <Money kobo={row.reward_kobo} tone="credit" sign />,
    });
  }
  return events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function ReferralSheet({
  row,
  close,
  onFlag,
  onClearFlags,
  onVoidReward,
}: ReferralSheetProps) {
  const [chain, setChain] = React.useState<ChainState | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setChain(null);
    getReferralChain(row.referrer_id, row.invitee_id).then((result) => {
      if (!cancelled) setChain(result);
    });
    return () => {
      cancelled = true;
    };
  }, [row.id, row.referrer_id, row.invitee_id]);

  const timeline = buildTimeline(row);
  const rewardMeta = rewardStatusMeta(row.reward_status);
  const canVoid = !row.rewarded_at;

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">{row.code}</span>
            <StatusBadge kind="referral" value={row.status} dot />
          </SheetTitle>
          <SheetDescription>
            {row.created_at && <RelativeTime value={row.created_at} />}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          <DetailList columns={2}>
            <DetailItem label="Referrer">
              <UserChip
                name={row.referrer_name}
                phone={row.referrer_phone}
                href={row.referrer_id ? (`/customers/${row.referrer_id}` as Route) : undefined}
              />
            </DetailItem>
            <DetailItem label="Invitee">
              <UserChip
                name={row.invitee_name}
                phone={row.invitee_phone}
                href={row.invitee_id ? (`/customers/${row.invitee_id}` as Route) : undefined}
              />
            </DetailItem>
            <DetailItem label="Reward">
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={rewardMeta.tone}>{rewardMeta.label}</StatusBadge>
              </span>
              {/* `reward_kobo` is the referrer's on every row since K1; the
                  friend's welcome bonus is its own column, and over the cap the
                  two differ. */}
              <span className="text-muted-foreground mt-1 flex flex-col gap-0.5 text-xs">
                <span>
                  Referrer <Money className="text-xs" kobo={row.reward_kobo} />
                </span>
                <span>
                  Friend <Money className="text-xs" kobo={row.invitee_reward_kobo} />
                </span>
              </span>
              {rewardMeta.hint && (
                <span className="text-muted-foreground mt-1 block text-xs">{rewardMeta.hint}</span>
              )}
            </DetailItem>
            <DetailItem label="Referrer's referrals" hint="All-time · last 24h">
              {row.referrer_referral_count ?? 0} · {row.referrer_referrals_24h ?? 0}
            </DetailItem>
          </DetailList>

          {row.admin_note && (
            <section className="flex flex-col gap-1">
              <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                Admin note
              </h3>
              <p className="bg-muted/40 rounded-lg border p-3 text-sm">{row.admin_note}</p>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Flags {row.flags && row.flags.length > 0 ? `(${row.flags.length})` : ''}
            </h3>
            <ReferralFlagBadges flags={row.flags} />
            {row.flags && row.flags.length > 0 && (
              <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
                {row.flags.map((flag) => (
                  <li key={flag}>
                    <span className="text-foreground font-medium">
                      {referralFlagMeta(flag).label}:
                    </span>{' '}
                    {referralFlagMeta(flag).hint}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Referral chain
            </h3>
            {chain === null ? (
              <p className="text-muted-foreground text-sm">Loading…</p>
            ) : (
              <div className="flex flex-col gap-2 text-sm">
                {chain.referrerWasReferredBy ? (
                  <p>
                    The referrer was themselves referred by{' '}
                    <span className="font-medium">
                      {chain.referrerWasReferredBy.referrer_name ?? 'someone'}
                    </span>
                    .
                  </p>
                ) : (
                  <p className="text-muted-foreground">No one referred the referrer.</p>
                )}
                {chain.inviteeHasReferred.length > 0 ? (
                  <p>
                    The invitee has gone on to refer{' '}
                    <span className="font-medium">{chain.inviteeHasReferred.length}</span>{' '}
                    {chain.inviteeHasReferred.length === 1 ? 'person' : 'people'}:{' '}
                    {chain.inviteeHasReferred.map((r, i) => (
                      <React.Fragment key={r.id}>
                        {i > 0 && ', '}
                        {r.invitee_name ?? 'Unknown'}
                      </React.Fragment>
                    ))}
                    .
                  </p>
                ) : (
                  <p className="text-muted-foreground">The invitee has not referred anyone yet.</p>
                )}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Timeline
            </h3>
            <ol className="flex flex-col gap-3">
              {timeline.map((event, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span aria-hidden className="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full" />
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{event.label}</span>
                    {event.detail}
                    <span className="text-muted-foreground text-xs">
                      <RelativeTime value={event.at} />
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap justify-end gap-2">
          {row.is_flagged ? (
            <Button variant="outline" onClick={() => onClearFlags(row)}>
              <FlagOffIcon />
              Clear flags
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onFlag(row)}>
              <FlagIcon />
              Flag
            </Button>
          )}
          <Button
            variant="destructive"
            disabled={!canVoid}
            title={canVoid ? undefined : 'Already paid — adjust the wallet instead.'}
            onClick={() => onVoidReward(row)}
          >
            <XCircleIcon />
            Void reward
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
