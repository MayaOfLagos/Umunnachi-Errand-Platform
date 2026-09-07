/** Small shared formatters for the payouts page — used by the table, the sheet and the dialogs. */

const KIND_LABEL: Record<string, string> = {
  runner: 'Runner',
  vendor: 'Vendor',
  customer: 'Customer',
};

export function kindLabel(kind: string | null | undefined): string {
  if (!kind) return 'Payee';
  return KIND_LABEL[kind] ?? kind;
}

const DATE = new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short' });
const DATE_YEAR = new Intl.DateTimeFormat('en-NG', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * "1 – 15 Aug 2026" for the earnings window a payout covers. Dates are plain `date` columns,
 * so they are parsed as local midnight rather than shifted through a timezone.
 */
export function formatPeriod(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return '—';
  const from = start ? parseDate(start) : null;
  const to = end ? parseDate(end) : null;
  if (from && to) return `${DATE.format(from)} – ${DATE_YEAR.format(to)}`;
  const one = from ?? to;
  return one ? DATE_YEAR.format(one) : '—';
}

function parseDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}
