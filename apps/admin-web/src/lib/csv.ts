/**
 * CSV export helpers — RFC 4180 quoting, UTF-8 BOM for Excel, optional formula neutralisation.
 * Pure functions; `downloadCsv` is the one browser-only piece (guarded).
 *
 *   const csv = toCsv(rows, [
 *     { key: 'ref', header: 'Ref' },
 *     { key: 'total_kobo', header: 'Total (₦)', value: (r) => r.total_kobo / 100 },
 *     { key: 'placed_at', header: 'Placed', value: (r) => r.placed_at },
 *   ]);
 *   downloadCsv(csvFilename('orders'), csv);
 */

export interface CsvColumn<T> {
  /** Property read when `value` is absent. */
  key: keyof T & string;
  header: string;
  value?: (row: T) => unknown;
}

export interface ToCsvOptions {
  delimiter?: ',' | ';' | '\t';
  /** Prepend the UTF-8 BOM so Excel opens ₦ and accents correctly (default true). */
  bom?: boolean;
  /**
   * Prefix cells starting with `=`, `@`, `\t` or `\r` with an apostrophe so spreadsheets do
   * not evaluate them as formulas (default true). `+`/`-` are left alone: phone numbers.
   */
  neutralizeFormulas?: boolean;
}

const NEEDS_QUOTES = /[",\r\n;\t]/;
/** UTF-8 byte-order mark (U+FEFF), written as a code point so no editor can mangle it. */
const BOM = String.fromCodePoint(0xfeff);

/** One cell → RFC 4180 text: quote when needed, double inner quotes. */
export function csvEscape(
  value: unknown,
  options: Pick<ToCsvOptions, 'neutralizeFormulas'> = {},
): string {
  let text = cellText(value);
  if ((options.neutralizeFormulas ?? true) && /^[=@\t\r]/.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function toCsv<T>(
  rows: readonly T[],
  columns: readonly CsvColumn<T>[],
  options: ToCsvOptions = {},
): string {
  const delimiter = options.delimiter ?? ',';
  const esc = (v: unknown) => csvEscape(v, options);
  const lines: string[] = [columns.map((c) => esc(c.header)).join(delimiter)];
  for (const row of rows) {
    lines.push(
      columns
        .map((c) => esc(c.value ? c.value(row) : (row as Record<string, unknown>)[c.key]))
        .join(delimiter),
    );
  }
  return `${options.bom === false ? '' : BOM}${lines.join('\r\n')}\r\n`;
}

/** `orders` → `orders-2026-09-06.csv` (local date). */
export function csvFilename(base: string, date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const safe =
    base
      .replace(/[^a-z0-9-_]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'export';
  return `${safe}-${y}-${m}-${d}.csv`;
}

/** Browser only: trigger a download of `csv` as `filename`. No-op on the server. */
export function downloadCsv(filename: string, csv: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
