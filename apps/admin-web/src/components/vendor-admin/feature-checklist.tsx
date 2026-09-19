'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { featureLabel } from './_lib/labels';
import type { BillingFeature } from './_lib/features-server';

export interface FeatureChecklistProps {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /**
   * The audience's real feature keys, from `admin_billing_features`. The list
   * used to be written in this app, which meant the editor could offer a key
   * nothing enforces and miss one a migration had added.
   */
  features: readonly BillingFeature[];
}

/**
 * Grid of checkboxes for the plan's `features` array — one per gated feature key.
 *
 * Three things the list itself decides, rather than this file:
 *
 *   - which keys exist, and for whom. The form submits whatever is ticked, so
 *     offering the vendor keys while editing a runner plan would strip `trips`,
 *     `instant_payout` and `surge_access` off the plan on save;
 *   - which are never gated. A rider keeps those at every tier, so the tick is
 *     not a choice;
 *   - which nothing reads yet. `admin_upsert_plan` refuses to add one
 *     (`feature_not_in_use`), so the box cannot be ticked on — but a plan that
 *     already sells one keeps it, because code does not silently take away
 *     something a stall or rider is paying for. Untick it and it is gone.
 */
export function FeatureChecklist({ value, onChange, disabled, features }: FeatureChecklistProps) {
  const toggle = (key: string, checked: boolean) => {
    onChange(checked ? [...value, key] : value.filter((k) => k !== key));
  };

  if (features.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        The feature list could not be read, so there is nothing to tick. Reload the page before
        saving, or the plan would be saved with no features at all.
      </p>
    );
  }

  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {features.map((feature) => {
        const id = `feature-${feature.key}`;
        const checked = value.includes(feature.key);
        const alwaysOn = feature.never_gated;
        const unread = !feature.in_use;
        return (
          <div key={feature.key} className="flex items-start gap-2">
            <Checkbox
              id={id}
              className="mt-0.5"
              checked={checked || alwaysOn}
              disabled={disabled || alwaysOn || (unread && !checked)}
              onCheckedChange={(next) => toggle(feature.key, next === true)}
            />
            <Label htmlFor={id} className="flex flex-col items-start gap-0.5 text-sm font-normal">
              <span>{featureLabel(feature.key)}</span>
              {alwaysOn && (
                <span className="text-muted-foreground text-xs">
                  Always on — it cannot be withheld
                </span>
              )}
              {!alwaysOn && unread && (
                <span className="text-muted-foreground text-xs">
                  {checked
                    ? 'Nothing reads this yet, so it does nothing. Untick it to stop selling it.'
                    : 'Nothing reads this yet, so it cannot be sold.'}
                </span>
              )}
            </Label>
          </div>
        );
      })}
    </div>
  );
}
