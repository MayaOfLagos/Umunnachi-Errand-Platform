import { cn } from '@/lib/utils';

export interface JsonDiffProps {
  before: unknown;
  after: unknown;
  className?: string;
}

type Row = { path: string; before: unknown; after: unknown; kind: 'added' | 'removed' | 'changed' | 'same' };

const ROW_TONE: Record<Row['kind'], string> = {
  added: 'bg-emerald-500/10 dark:bg-emerald-500/15',
  removed: 'bg-destructive/10 dark:bg-destructive/15',
  changed: 'bg-amber-500/10 dark:bg-amber-400/15',
  same: '',
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Flatten a JSON value to dotted-path leaves so nested `before`/`after` line up row by row. */
function flatten(value: unknown, prefix = '', out: Record<string, unknown> = {}): Record<string, unknown> {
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

function buildRows(before: unknown, after: unknown): Row[] {
  const b = before == null ? {} : flatten(before);
  const a = after == null ? {} : flatten(after);
  const paths = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
  return paths.map((path) => {
    const hasBefore = path in b;
    const hasAfter = path in a;
    let kind: Row['kind'] = 'same';
    if (!hasBefore && hasAfter) kind = 'added';
    else if (hasBefore && !hasAfter) kind = 'removed';
    else if (JSON.stringify(b[path]) !== JSON.stringify(a[path])) kind = 'changed';
    return { path, before: hasBefore ? b[path] : undefined, after: hasAfter ? a[path] : undefined, kind };
  });
}

/**
 * Before/after diff for an `audit_log` row. Flattens nested JSON into dotted-path rows and
 * tints added/removed/changed keys. Placeholder for Amara's `JsonViewer` diff mode (R-6) —
 * same intent (before/after highlighted), swap the import when it lands.
 */
export function JsonDiff({ before, after, className }: JsonDiffProps) {
  if (before == null && after == null) {
    return <p className="text-muted-foreground text-sm">No details recorded for this entry.</p>;
  }
  const rows = buildRows(before, after);
  if (rows.length === 0) {
    return <p className="text-muted-foreground text-sm">Empty before and after.</p>;
  }

  return (
    <div className={cn('overflow-hidden rounded-lg border', className)}>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-muted/40 text-muted-foreground">
            <th className="w-2/5 px-3 py-2 text-left font-medium">Field</th>
            <th className="w-[30%] px-3 py-2 text-left font-medium">Before</th>
            <th className="w-[30%] px-3 py-2 text-left font-medium">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.path} className={cn('border-t align-top', ROW_TONE[row.kind])}>
              <td className="text-muted-foreground px-3 py-2 font-mono">{row.path}</td>
              <td className="px-3 py-2 font-mono break-all whitespace-pre-wrap">
                {stringify(row.before)}
              </td>
              <td className="px-3 py-2 font-mono break-all whitespace-pre-wrap">
                {stringify(row.after)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
