'use client';

/**
 * Renders an `admin_settings` value the way an operator reads it: money as ₦
 * with the stored kobo in a tooltip, percentages with a %, times as HH:MM,
 * booleans as on/off, lists as chips, objects as a compact key → value grid.
 *
 * Display only — nothing here writes. The editor lives in
 * `settings/_components/setting-editor-dialog.tsx`.
 */

import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SettingValueType } from './key-meta';

export interface SettingValueProps {
  value: unknown;
  type: SettingValueType;
  /** Dimmed rendering, used for the "current" side of a proposed change. */
  muted?: boolean;
  className?: string;
}

function Chip({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <span
      className={cn(
        'bg-muted/70 inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-xs',
        muted && 'text-muted-foreground',
      )}
    >
      {children}
    </span>
  );
}

function Kobo({ kobo, muted }: { kobo: number; muted?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'cursor-help font-mono tabular-nums underline-offset-4 hover:underline',
            muted && 'text-muted-foreground',
          )}
        >
          {formatNaira(kobo)}
        </span>
      </TooltipTrigger>
      <TooltipContent>{kobo.toLocaleString('en-NG')} kobo</TooltipContent>
    </Tooltip>
  );
}

function entryLabel(type: SettingValueType, key: string): string {
  if (type.kind === 'map' && type.entryLabels?.[key]) return type.entryLabels[key] as string;
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function choiceLabel(type: SettingValueType, value: unknown): string {
  if (type.kind !== 'choice' || typeof value !== 'string') return String(value);
  return type.options.find((o) => o.value === value)?.label ?? value;
}

function checklistLabel(type: SettingValueType, key: string): string {
  if (type.kind === 'checklist' && type.optionLabels?.[key])
    return type.optionLabels[key] as string;
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A one-line summary used in tight places (the pending card, the flag list). */
export function formatSettingValue(value: unknown, type: SettingValueType): string {
  // `""` and null are the same thing: a setting an admin cleared. Nothing can
  // write a JSON null through `admin_update_setting`, so `""` is what "not set"
  // looks like on every key that allows one.
  if (value === null || value === undefined || value === '') return 'not set';
  switch (type.kind) {
    case 'kobo':
      return typeof value === 'number' ? formatNaira(value) : JSON.stringify(value);
    case 'percent':
      return typeof value === 'number' ? `${value}%` : JSON.stringify(value);
    case 'multiplier':
      return typeof value === 'number' ? `×${value}` : JSON.stringify(value);
    case 'integer':
      return typeof value === 'number'
        ? `${value.toLocaleString('en-NG')}${type.unit ? ` ${type.unit}` : ''}`
        : JSON.stringify(value);
    case 'boolean':
      return value === true ? 'On' : 'Off';
    case 'time':
    case 'text':
    case 'phone':
    case 'timezone':
    case 'date':
    case 'email':
    case 'domain':
      return typeof value === 'string' ? value : JSON.stringify(value);
    case 'choice':
      return choiceLabel(type, value);
    case 'numberList':
      return Array.isArray(value)
        ? value.map((v) => `${v}${type.unit ? ` ${type.unit}` : ''}`).join(', ')
        : JSON.stringify(value);
    case 'koboList':
      return Array.isArray(value)
        ? value.map((v) => (typeof v === 'number' ? formatNaira(v) : String(v))).join(', ')
        : JSON.stringify(value);
    case 'checklist': {
      if (!Array.isArray(value)) return JSON.stringify(value);
      if (value.length === 0) return 'none';
      return value.map((v) => checklistLabel(type, String(v))).join(', ');
    }
    case 'map': {
      const count =
        typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).length : 0;
      return `${count} ${count === 1 ? 'value' : 'values'}`;
    }
    case 'villageMultipliers': {
      const count =
        typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).length : 0;
      return count === 0 ? 'no surge' : `${count} ${count === 1 ? 'village' : 'villages'}`;
    }
    default: {
      const text = JSON.stringify(value);
      return text.length > 48 ? `${text.slice(0, 45)}…` : text;
    }
  }
}

export function SettingValue({ value, type, muted, className }: SettingValueProps) {
  const dim = muted ? 'text-muted-foreground' : '';

  if (value === null || value === undefined || value === '') {
    return <span className="text-muted-foreground text-sm italic">not set</span>;
  }

  switch (type.kind) {
    case 'kobo':
      return typeof value === 'number' ? (
        <span className={cn('text-sm font-medium', className)}>
          <Kobo kobo={value} muted={muted} />
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'percent':
      return typeof value === 'number' ? (
        <span className={cn('font-mono text-sm font-medium tabular-nums', dim, className)}>
          {value}%
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'multiplier':
      return typeof value === 'number' ? (
        <span className={cn('font-mono text-sm font-medium tabular-nums', dim, className)}>
          ×{value}
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'integer':
      return typeof value === 'number' ? (
        <span className={cn('text-sm font-medium', dim, className)}>
          <span className="font-mono tabular-nums">{value.toLocaleString('en-NG')}</span>
          {type.unit && <span className="text-muted-foreground ml-1 font-normal">{type.unit}</span>}
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'boolean':
      return (
        <Badge variant={value === true ? 'default' : 'secondary'} className={className}>
          {value === true ? 'On' : 'Off'}
        </Badge>
      );

    case 'time':
      return (
        <span className={cn('font-mono text-sm font-medium tabular-nums', dim, className)}>
          {typeof value === 'string' ? value : JSON.stringify(value)}
        </span>
      );

    case 'phone':
    case 'timezone':
    case 'date':
    case 'email':
    case 'domain':
      return (
        <span className={cn('font-mono text-sm [overflow-wrap:anywhere]', dim, className)}>
          {typeof value === 'string' ? value : JSON.stringify(value)}
        </span>
      );

    case 'text':
      return (
        <span className={cn('text-pretty text-sm', dim, className)}>
          {typeof value === 'string' ? value : JSON.stringify(value)}
        </span>
      );

    case 'choice':
      return (
        <Badge variant="secondary" className={className}>
          {choiceLabel(type, value)}
        </Badge>
      );

    case 'numberList':
      return Array.isArray(value) ? (
        <span className={cn('flex flex-wrap items-center gap-1', className)}>
          {value.length === 0 && (
            <span className="text-muted-foreground text-sm italic">empty</span>
          )}
          {value.map((v, i) => (
            <Chip key={`${String(v)}-${i}`} muted={muted}>
              {String(v)}
              {type.unit ? ` ${type.unit}` : ''}
            </Chip>
          ))}
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'koboList':
      return Array.isArray(value) ? (
        <span className={cn('flex flex-wrap items-center gap-1', className)}>
          {value.length === 0 && (
            <span className="text-muted-foreground text-sm italic">no amounts offered</span>
          )}
          {value.map((v, i) => (
            <Chip key={`${String(v)}-${i}`} muted={muted}>
              {typeof v === 'number' ? formatNaira(v) : String(v)}
            </Chip>
          ))}
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'checklist':
      return Array.isArray(value) ? (
        <span className={cn('flex flex-wrap items-center gap-1', className)}>
          {value.length === 0 && (
            <span className="text-muted-foreground text-sm italic">none ticked</span>
          )}
          {value.map((v, i) => (
            <Chip key={`${String(v)}-${i}`} muted={muted}>
              {checklistLabel(type, String(v))}
            </Chip>
          ))}
        </span>
      ) : (
        <RawJson value={value} className={className} />
      );

    case 'map': {
      if (typeof value !== 'object' || Array.isArray(value)) {
        return <RawJson value={value} className={className} />;
      }
      const obj = value as Record<string, unknown>;
      const keys = [
        ...type.entries.filter((k) => k in obj),
        ...Object.keys(obj).filter((k) => !type.entries.includes(k)),
      ];
      return (
        <dl className={cn('grid gap-x-4 gap-y-1', className)}>
          {keys.map((k) => (
            <div key={k} className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground min-w-0 text-xs">{entryLabel(type, k)}</dt>
              <dd className="font-mono text-xs font-medium tabular-nums">
                {type.entryType === 'kobo' && typeof obj[k] === 'number'
                  ? formatNaira(obj[k] as number)
                  : type.entryType === 'percent' && typeof obj[k] === 'number'
                    ? `${obj[k] as number}%`
                    : `${String(obj[k])}${type.entryUnit ? ` ${type.entryUnit}` : ''}`}
              </dd>
            </div>
          ))}
        </dl>
      );
    }

    case 'villageMultipliers': {
      if (typeof value !== 'object' || Array.isArray(value)) {
        return <RawJson value={value} className={className} />;
      }
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      if (keys.length === 0) {
        return (
          <span className="text-muted-foreground text-sm italic">
            No village is surging right now
          </span>
        );
      }
      return (
        <span className={cn('flex flex-wrap items-center gap-1', className)}>
          {keys.map((k) => (
            <Chip key={k} muted={muted}>
              {k} ×{String(obj[k])}
            </Chip>
          ))}
        </span>
      );
    }

    default:
      return <RawJson value={value} className={className} />;
  }
}

function RawJson({ value, className }: { value: unknown; className?: string }) {
  const text = JSON.stringify(value, null, 0);
  return (
    <code
      className={cn(
        'bg-muted/70 block max-w-full overflow-x-auto rounded-md px-2 py-1 font-mono text-xs',
        className,
      )}
    >
      {text}
    </code>
  );
}
