'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { FEATURE_KEYS, featureLabel } from './_lib/labels';

export interface FeatureChecklistProps {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}

/** Grid of checkboxes for the plan's `features` array — one per gated feature key. */
export function FeatureChecklist({ value, onChange, disabled }: FeatureChecklistProps) {
  const toggle = (key: string, checked: boolean) => {
    onChange(checked ? [...value, key] : value.filter((k) => k !== key));
  };

  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {FEATURE_KEYS.map((key) => {
        const id = `feature-${key}`;
        const checked = value.includes(key);
        return (
          <div key={key} className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={checked}
              disabled={disabled}
              onCheckedChange={(next) => toggle(key, next === true)}
            />
            <Label htmlFor={id} className="text-sm font-normal">
              {featureLabel(key)}
            </Label>
          </div>
        );
      })}
    </div>
  );
}
