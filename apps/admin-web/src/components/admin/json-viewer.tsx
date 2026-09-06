'use client';

import * as React from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { CopyButton } from '@/components/admin/copy-button';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Tree viewer
// ---------------------------------------------------------------------------

export interface JsonTreeProps {
  value: unknown;
  /** Levels open by default (default 2). */
  defaultExpandedDepth?: number;
  /** Copy-JSON button in the corner (default true). */
  copy?: boolean;
  /** Tailwind max-height class for the scroll area, e.g. `max-h-96`. */
  maxHeightClassName?: string;
  className?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function summary(v: unknown): string {
  if (Array.isArray(v)) return v.length === 1 ? '1 item' : `${v.length} items`;
  if (isPlainObject(v)) {
    const n = Object.keys(v).length;
    return n === 1 ? '1 key' : `${n} keys`;
  }
  return '';
}

function Primitive({ value }: { value: unknown }) {
  if (value === null) return <span className="text-muted-foreground italic">null</span>;
  if (value === undefined) return <span className="text-muted-foreground italic">undefined</span>;
  if (typeof value === 'string')
    return <span className="text-foreground">&quot;{value}&quot;</span>;
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'bigint') {
    return <span className="text-primary font-medium">{String(value)}</span>;
  }
  return <span>{JSON.stringify(value)}</span>;
}

function Node({
  name,
  value,
  depth,
  defaultExpandedDepth,
}: {
  name: string | null;
  value: unknown;
  depth: number;
  defaultExpandedDepth: number;
}) {
  const [open, setOpen] = React.useState(depth < defaultExpandedDepth);
  const isBranch = Array.isArray(value) || isPlainObject(value);
  const label = name !== null && (
    <span className="text-muted-foreground">
      {name}
      <span className="text-muted-foreground/70">: </span>
    </span>
  );

  if (!isBranch) {
    return (
      <div className="flex min-w-0 gap-1 py-0.5 pl-5">
        {label && <span className="shrink-0 whitespace-nowrap">{label}</span>}
        <span className="min-w-0 break-all">
          <Primitive value={value} />
        </span>
      </div>
    );
  }

  const entries: [string, unknown][] = Array.isArray(value)
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value as Record<string, unknown>);
  const empty = entries.length === 0;

  return (
    <Collapsible open={open && !empty} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className={cn(
          'hover:bg-muted/60 flex w-full items-center gap-1 rounded-sm py-0.5 pr-1 text-left',
          empty && 'cursor-default',
        )}
        disabled={empty}
      >
        <ChevronRightIcon
          className={cn(
            'text-muted-foreground size-3.5 shrink-0 transition-transform',
            open && !empty && 'rotate-90',
            empty && 'opacity-0',
          )}
        />
        {label}
        <span className="text-muted-foreground/80">
          {Array.isArray(value) ? '[' : '{'}
          {empty ? '' : ` ${summary(value)} `}
          {Array.isArray(value) ? ']' : '}'}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-border/60 ml-[7px] border-l pl-1">
        {entries.map(([k, v]) => (
          <Node
            key={k}
            name={k}
            value={v}
            depth={depth + 1}
            defaultExpandedDepth={defaultExpandedDepth}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * Collapsible JSON tree for `jsonb` columns (payloads, settings values, audit `after`).
 *
 *   <JsonViewer value={row.payload} />
 */
export function JsonTree({
  value,
  defaultExpandedDepth = 2,
  copy = true,
  maxHeightClassName = 'max-h-96',
  className,
}: JsonTreeProps) {
  const text = React.useMemo(() => JSON.stringify(value ?? null, null, 2), [value]);
  return (
    <div
      data-slot="json-viewer"
      className={cn(
        'bg-muted/40 relative overflow-auto rounded-lg border p-2 font-mono text-xs',
        maxHeightClassName,
        className,
      )}
    >
      {copy && (
        <div className="absolute right-1 top-1">
          <CopyButton value={text} label="Copy JSON" />
        </div>
      )}
      <Node name={null} value={value} depth={0} defaultExpandedDepth={defaultExpandedDepth} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Diff (before / after) — lifted from Chidi's growth helper
// ---------------------------------------------------------------------------

export interface JsonDiffProps {
  before: unknown;
  after: unknown;
  /** Hide rows whose value did not change (default false). */
  hideUnchanged?: boolean;
  className?: string;
}

type DiffKind = 'added' | 'removed' | 'changed' | 'same';
type DiffRow = { path: string; before: unknown; after: unknown; kind: DiffKind };

const ROW_TONE: Record<DiffKind, string> = {
  added: 'bg-emerald-500/10 dark:bg-emerald-500/15',
  removed: 'bg-destructive/10 dark:bg-destructive/15',
  changed: 'bg-amber-500/10 dark:bg-amber-400/15',
  same: '',
};

/** Flatten to dotted-path leaves so nested before/after line up row by row. */
function flatten(
  value: unknown,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) out[prefix || '(empty)'] = {};
    for (const key of keys) flatten(value[key], prefix ? `${prefix}.${key}` : key, out);
    return out;
  }
  out[prefix || '(value)'] = value;
  return out;
}

function stringify(v: unknown): string {
  if (v === undefined) return '—';
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

export function diffRows(before: unknown, after: unknown): DiffRow[] {
  const b = before == null ? {} : flatten(before);
  const a = after == null ? {} : flatten(after);
  const paths = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
  return paths.map((path) => {
    const hasBefore = path in b;
    const hasAfter = path in a;
    let kind: DiffKind = 'same';
    if (!hasBefore && hasAfter) kind = 'added';
    else if (hasBefore && !hasAfter) kind = 'removed';
    else if (JSON.stringify(b[path]) !== JSON.stringify(a[path])) kind = 'changed';
    return {
      path,
      before: hasBefore ? b[path] : undefined,
      after: hasAfter ? a[path] : undefined,
      kind,
    };
  });
}

/**
 * Before/after table for an `audit_log` row: dotted-path rows, added/removed/changed tinted.
 *
 *   <JsonDiff before={row.before} after={row.after} />
 */
export function JsonDiff({ before, after, hideUnchanged = false, className }: JsonDiffProps) {
  if (before == null && after == null) {
    return <p className="text-muted-foreground text-sm">No details recorded for this entry.</p>;
  }
  const all = diffRows(before, after);
  const rows = hideUnchanged ? all.filter((r) => r.kind !== 'same') : all;
  const changed = all.filter((r) => r.kind !== 'same').length;

  if (all.length === 0) {
    return <p className="text-muted-foreground text-sm">Empty before and after.</p>;
  }

  return (
    <div data-slot="json-diff" className={cn('overflow-hidden rounded-lg border', className)}>
      <table className="w-full border-collapse text-xs">
        <caption className="bg-muted/40 text-muted-foreground border-b px-3 py-1.5 text-left">
          {changed === 0 ? 'No changes' : `${changed} ${changed === 1 ? 'change' : 'changes'}`}
          {hideUnchanged && all.length !== rows.length
            ? ` · ${all.length - rows.length} unchanged hidden`
            : ''}
        </caption>
        <thead>
          <tr className="bg-muted/40 text-muted-foreground">
            <th className="w-2/5 px-3 py-2 text-left font-medium">Field</th>
            <th className="w-[30%] px-3 py-2 text-left font-medium">Before</th>
            <th className="w-[30%] px-3 py-2 text-left font-medium">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.path}
              data-kind={row.kind}
              className={cn('border-t align-top', ROW_TONE[row.kind])}
            >
              <td className="text-muted-foreground px-3 py-2 font-mono">{row.path}</td>
              <td className="whitespace-pre-wrap break-all px-3 py-2 font-mono">
                {stringify(row.before)}
              </td>
              <td className="whitespace-pre-wrap break-all px-3 py-2 font-mono">
                {stringify(row.after)}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="text-muted-foreground px-3 py-4 text-center">
                Nothing changed.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One entry point: <JsonViewer value={…} /> or <JsonViewer before={…} after={…} />
// ---------------------------------------------------------------------------

export type JsonViewerProps =
  (JsonTreeProps & { before?: never; after?: never }) | (JsonDiffProps & { value?: never });

export function JsonViewer(props: JsonViewerProps) {
  if ('before' in props || 'after' in props) {
    const { before, after, hideUnchanged, className } = props as JsonDiffProps;
    return (
      <JsonDiff before={before} after={after} hideUnchanged={hideUnchanged} className={className} />
    );
  }
  return <JsonTree {...(props as JsonTreeProps)} />;
}
