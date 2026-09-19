'use client';

/**
 * Featured listing, in one row, beside the plan.
 *
 * Until DB-2's `20260918000031` there were two unrelated switches with the same
 * name: the admin star (`vendors.is_featured`), which the catalogue read, and
 * the `featured_listing` feature, which a Pro plan sold and nothing read. Four
 * stalls held Pro, three were starred, and the two sets did not overlap.
 *
 * `customer_vendors.is_featured` is now the star **OR** the feature, so this row
 * shows both halves and says which one is doing the work. The star is what it
 * always was — an admin granting one stall the featured listing, whatever plan
 * they are on — so it sits here rather than only in a row menu, and the
 * feature's own override sits beside it (owner decision 4, 2026-09-18).
 *
 * Featured only breaks a tie inside a distance band (ADR-004): a featured stall
 * never outranks a nearer one, and the copy says so, because "featured" reads
 * like "first" to everybody who has not read the ADR.
 */

import * as React from 'react';
import { StarIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { featureReasonLabel } from '@/components/vendor-admin/_lib/labels';
import { featureVendor } from '../../_lib/actions';
import { clearVendorFeature, setVendorFeature } from '../_lib/actions';

interface FeatureOverride {
  feature: string;
  enabled: boolean;
  note: string | null;
  set_by: string | null;
  set_at: string;
}

export interface FeaturedGrantRowProps {
  vendorId: string;
  vendorName: string;
  /** `vendors.is_featured` — the admin star. */
  starred: boolean;
  /** `featured_listing` resolved from the plan, a per-stall grant or billing exemption. */
  entitled: boolean;
  reason?: string;
  override?: FeatureOverride;
}

export function FeaturedGrantRow({
  vendorId,
  vendorName,
  starred,
  entitled,
  reason,
  override,
}: FeaturedGrantRowProps) {
  const [confirming, setConfirming] = React.useState<boolean | null>(null);
  const [clearing, setClearing] = React.useState(false);
  const [starTarget, setStarTarget] = React.useState<boolean | null>(null);
  const [pending, startTransition] = React.useTransition();

  const hasOverride = Boolean(override);
  const featureOn = override ? override.enabled : entitled;
  const effective = starred || featureOn;

  const toggleStar = (next: boolean) =>
    startTransition(async () => {
      const result = await featureVendor({ id: vendorId, featured: next });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: next ? 'Featured by an admin' : 'Admin feature withdrawn',
        description: next
          ? `${vendorName} is featured to customers, whatever plan they are on.`
          : `${vendorName} keeps the featured listing only if their plan gives it.`,
        type: 'success',
      });
      setStarTarget(null);
    });

  return (
    <>
      <Item variant="outline" className="flex-col items-stretch gap-3">
        <ItemContent className="min-w-0">
          <ItemTitle className="flex flex-wrap items-center gap-1.5">
            Featured listing
            <StatusBadge tone={effective ? 'success' : 'secondary'}>
              {effective ? 'Featured to customers' : 'Not featured'}
            </StatusBadge>
          </ItemTitle>
          <ItemDescription className="text-pretty">
            A featured stall wins a tie <em>inside</em> a distance band on the customer home screen.
            It never outranks a nearer stall, and it never reaches a customer the stall would not
            otherwise reach. Two things grant it, and either is enough.
          </ItemDescription>
        </ItemContent>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <StarIcon className="text-muted-foreground size-3.5 shrink-0" />
                Granted by an admin
              </p>
              <p className="text-muted-foreground text-xs">
                Given to this stall directly, whatever plan they are on. The same switch as the star
                on the vendors list.
              </p>
            </div>
            <Switch
              checked={starred}
              disabled={pending}
              aria-label={`Admin featured grant — currently ${starred ? 'on' : 'off'}`}
              onCheckedChange={(next) => setStarTarget(next)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">From their plan</p>
              <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                <span>
                  {featureOn ? 'Included' : 'Not included'}
                  {reason ? ` — ${featureReasonLabel(reason)}` : ''}
                </span>
                {hasOverride && (
                  <StatusBadge tone="warning" className="font-normal">
                    Override: forced {override?.enabled ? 'on' : 'off'}
                  </StatusBadge>
                )}
              </p>
              {hasOverride && (
                <p className="text-muted-foreground text-xs">
                  {override?.note ? `“${override.note}” · ` : ''}
                  set <RelativeTime value={override?.set_at} />
                </p>
              )}
            </div>
            <ItemActions className="shrink-0 items-center gap-2">
              {hasOverride && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear the featured listing override"
                  onClick={() => setClearing(true)}
                >
                  <XIcon />
                </Button>
              )}
              <Switch
                checked={featureOn}
                aria-label={`Featured listing from the plan — currently ${featureOn ? 'on' : 'off'}`}
                onCheckedChange={(next) => setConfirming(next)}
              />
            </ItemActions>
          </div>
        </div>
      </Item>

      <ConfirmDialog
        open={starTarget !== null}
        onOpenChange={(o) => !o && setStarTarget(null)}
        title={
          starTarget
            ? `Feature ${vendorName} to customers?`
            : `Withdraw the admin feature from ${vendorName}?`
        }
        description={
          starTarget
            ? 'They win a tie against stalls the same distance away, on every customer home screen, until this is withdrawn. It does not put them in front of a nearer stall.'
            : 'They keep the featured listing only if their plan or an override gives it. Nothing else about the stall changes.'
        }
        confirmLabel={starTarget ? 'Feature this stall' : 'Withdraw'}
        onConfirm={() => toggleStar(starTarget ?? false)}
      />

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={`Force featured listing ${confirming ? 'on' : 'off'} for ${vendorName}?`}
        description="This creates an admin override that wins over the plan-derived value until cleared. The admin grant above is separate — while it is on, the stall is featured whatever this says."
        confirmLabel={confirming ? 'Force on' : 'Force off'}
        requireReason={{ label: 'Note (optional)', minLength: 0, placeholder: 'Why the override?' }}
        onConfirm={(reason) =>
          setVendorFeature({
            vendorId,
            feature: 'featured_listing',
            enabled: confirming ?? false,
            note: reason || undefined,
          })
        }
        successToast={{ title: 'Featured listing override set' }}
      />

      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title="Clear the featured listing override?"
        description="The feature reverts to whatever the plan or platform default resolves to. The admin grant above is unaffected."
        confirmLabel="Clear override"
        onConfirm={() => clearVendorFeature({ vendorId, feature: 'featured_listing' })}
        successToast={{ title: 'Featured listing override cleared' }}
      />
    </>
  );
}
