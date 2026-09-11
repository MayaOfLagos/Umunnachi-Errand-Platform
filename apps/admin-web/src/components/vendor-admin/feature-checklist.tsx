'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { featureKeysFor, featureLabel, RUNNER_NEVER_GATED, type PlanAudience } from './_lib/labels';

export interface FeatureChecklistProps {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /** Which audience's keys to offer. A plan may only list its own (`admin_upsert_plan`). */
  audience?: PlanAudience;
}

/**
 * Grid of checkboxes for the plan's `features` array — one per gated feature key.
 *
 * The list is audience-scoped. Offering the vendor keys while editing a runner
 * plan would not just look wrong: the form submits whatever is ticked, so saving
 * would strip `trips`, `instant_payout` and `surge_access` off the plan.
 */
export function FeatureChecklist({ value, onChange, disabled, audience }: FeatureChecklistProps) {
  const keys = featureKeysFor(audience);
  const toggle = (key: string, checked: boolean) => {
    onChange(checked ? [...value, key] : value.filter((k) => k !== key));
  };

  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {keys.map((key) => {
        const id = `feature-${key}`;
        const checked = value.includes(key);
        // A rider keeps these whatever the plan says, so the tick is not a choice.
        const alwaysOn = audience === 'runner' && RUNNER_NEVER_GATED.includes(key);
        return (
          <div key={key} className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={checked || alwaysOn}
              disabled={disabled || alwaysOn}
              onCheckedChange={(next) => toggle(key, next === true)}
            />
            <Label htmlFor={id} className="text-sm font-normal">
              {featureLabel(key)}
              {alwaysOn && (
                <span className="text-muted-foreground ml-1 text-xs">— always on</span>
              )}
            </Label>
          </div>
        );
      })}
    </div>
  );
}
