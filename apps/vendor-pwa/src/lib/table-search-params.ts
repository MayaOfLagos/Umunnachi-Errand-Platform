/**
 * URL state contract for every vendor list:
 *
 *   ?page=2&size=50&sort=placed_at&dir=desc&q=eke&status=delivered,disputed&village=<id>
 *
 * - `page` is 1-based; omitted when 1.        - `size` ∈ 10 | 20 | 50 (default 20).
 * - `sort` is a column id the server knows.   - `dir` is asc | desc.
 * - `q` is the free-text search.              - every other key is a facet, comma-joined.
 *
 * Server: `const params = parseTableSearchParams(await searchParams, { sortable, facetKeys })`
 * then `.range(from, to)` from `toRange(params.page, params.size)`.
 * Client: `useTableSearchParams()` (hooks) wraps `buildHref` for the DataTable family.
 *
 * Works in both server and client code — no React, no Next imports.
 */
import { z } from 'zod';

export const PAGE_SIZES = [10, 20, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 20;

export type SortDir = 'asc' | 'desc';

export const RESERVED_KEYS = ['page', 'size', 'sort', 'dir', 'q'] as const;
export type ReservedKey = (typeof RESERVED_KEYS)[number];

/** Shape Next hands to `page.tsx` after `await searchParams`. */
export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface TableSearchParams {
  page: number;
  size: PageSize;
  sort: string | null;
  dir: SortDir;
  q: string;
  /** Every non-reserved key, split on commas. `?status=a,b` → `{ status: ['a', 'b'] }`. */
  facets: Record<string, string[]>;
}

export interface ParseTableSearchParamsOptions {
  /** Applied when `?sort` is absent or not in `sortable`. */
  defaultSort?: string | null;
  defaultDir?: SortDir;
  defaultSize?: PageSize;
  /** Whitelist of sortable column ids. Anything else falls back to `defaultSort`. */
  sortable?: readonly string[];
  /** Whitelist of facet keys. When omitted every non-reserved key is collected. */
  facetKeys?: readonly string[];
}

const pageSchema = z.coerce.number().int().min(1).catch(1);
const dirSchema = z.enum(['asc', 'desc']);
const qSchema = z.string().trim().max(200).catch('');

function isPageSize(n: number): n is PageSize {
  return (PAGE_SIZES as readonly number[]).includes(n);
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function splitFacet(v: string | string[] | undefined): string[] {
  const list = Array.isArray(v) ? v : v == null ? [] : [v];
  const out: string[] = [];
  for (const item of list) {
    for (const part of item.split(',')) {
      const trimmed = part.trim();
      if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
  }
  return out;
}

/** Parse and clamp raw search params into the table contract. Never throws. */
export function parseTableSearchParams(
  raw: RawSearchParams | URLSearchParams | undefined,
  options: ParseTableSearchParamsOptions = {},
): TableSearchParams {
  const rec: RawSearchParams =
    raw instanceof URLSearchParams ? urlSearchParamsToRaw(raw) : (raw ?? {});
  const defaultSize = options.defaultSize ?? DEFAULT_PAGE_SIZE;
  const defaultDir = options.defaultDir ?? 'desc';

  const page = pageSchema.parse(first(rec.page));

  const sizeNum = z.coerce.number().int().catch(defaultSize).parse(first(rec.size));
  const size: PageSize = isPageSize(sizeNum) ? sizeNum : defaultSize;

  const rawSort = first(rec.sort)?.trim() || null;
  const sort =
    rawSort && (!options.sortable || options.sortable.includes(rawSort))
      ? rawSort
      : (options.defaultSort ?? null);

  const dirParsed = dirSchema.safeParse(first(rec.dir));
  // A direction only makes sense with a sort the server accepted; otherwise use the default.
  const dir: SortDir = rawSort === sort && dirParsed.success ? dirParsed.data : defaultDir;

  const q = qSchema.parse(first(rec.q));

  const facets: Record<string, string[]> = {};
  const keys = options.facetKeys ?? Object.keys(rec).filter((k) => !isReservedKey(k));
  for (const key of keys) {
    const values = splitFacet(rec[key]);
    if (values.length) facets[key] = values;
  }

  return { page, size, sort, dir, q, facets };
}

export function isReservedKey(key: string): key is ReservedKey {
  return (RESERVED_KEYS as readonly string[]).includes(key);
}

/** `URLSearchParams` → the record shape Next uses, keeping repeated keys as arrays. */
export function urlSearchParamsToRaw(sp: URLSearchParams): RawSearchParams {
  const out: RawSearchParams = {};
  for (const [key, value] of sp.entries()) {
    const existing = out[key];
    if (existing === undefined) out[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else out[key] = [existing, value];
  }
  return out;
}

/** Zero-based inclusive bounds for PostgREST `.range(from, to)`. */
export function toRange(page: number, size: number): { from: number; to: number } {
  const p = Math.max(1, Math.floor(page));
  const s = Math.max(1, Math.floor(size));
  const from = (p - 1) * s;
  return { from, to: from + s - 1 };
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, size)));
}

/** Zero-based-inclusive human range for "Showing 21–40 of 312". */
export function visibleRange(
  page: number,
  size: number,
  total: number,
): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const { from } = toRange(page, size);
  // A page past the end has no rows: `{ 0, 0 }` lets the caller say so instead of "8–8 of 8".
  if (from >= total) return { from: 0, to: 0 };
  return { from: from + 1, to: Math.min(from + size, total) };
}

export function facet(params: TableSearchParams, key: string): string[] {
  return params.facets[key] ?? [];
}

export function facetOne(params: TableSearchParams, key: string): string | null {
  return params.facets[key]?.[0] ?? null;
}

export function hasActiveFilters(params: TableSearchParams): boolean {
  return params.q.length > 0 || Object.keys(params.facets).length > 0;
}

/** Serialise back to `URLSearchParams`, omitting defaults so URLs stay short. */
export function serializeTableSearchParams(params: TableSearchParams): URLSearchParams {
  const sp = new URLSearchParams();
  if (params.page > 1) sp.set('page', String(params.page));
  if (params.size !== DEFAULT_PAGE_SIZE) sp.set('size', String(params.size));
  if (params.sort) {
    sp.set('sort', params.sort);
    sp.set('dir', params.dir);
  }
  if (params.q) sp.set('q', params.q);
  for (const [key, values] of Object.entries(params.facets)) {
    if (values.length) sp.set(key, values.join(','));
  }
  return sp;
}

/**
 * Patch semantics for `buildHref` / `setParams`:
 *   `null` or `''` removes the key · arrays are comma-joined (empty array removes) ·
 *   numbers are stringified · any change other than `page` resets `page` to 1 unless
 *   the patch sets `page` itself.
 */
export type TableParamsPatch = {
  page?: number | null;
  size?: number | null;
  sort?: string | null;
  dir?: SortDir | null;
  q?: string | null;
} & Record<string, string | number | readonly string[] | null | undefined>;

type HrefSource = TableSearchParams | URLSearchParams | RawSearchParams | string;

function toSearchParams(current: HrefSource): URLSearchParams {
  if (typeof current === 'string') return new URLSearchParams(current.replace(/^\?/, ''));
  if (current instanceof URLSearchParams) return new URLSearchParams(current);
  if (isTableSearchParams(current)) return serializeTableSearchParams(current);
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) {
    if (value === undefined) continue;
    sp.set(key, Array.isArray(value) ? value.join(',') : value);
  }
  return sp;
}

function isTableSearchParams(v: HrefSource): v is TableSearchParams {
  return (
    typeof v === 'object' &&
    v !== null &&
    !(v instanceof URLSearchParams) &&
    'facets' in v &&
    typeof (v as TableSearchParams).page === 'number'
  );
}

/**
 * Build `pathname?query` for a link or `router.push`, applying a patch on top of the
 * current params. Pass the current `TableSearchParams`, a `URLSearchParams`, the raw
 * record, or a query string.
 */
export function buildHref(
  pathname: string,
  current: HrefSource,
  patch: TableParamsPatch = {},
): string {
  const sp = toSearchParams(current);
  const keys = Object.keys(patch);
  const touchesNonPage = keys.some((k) => k !== 'page');

  for (const key of keys) {
    const value = patch[key];
    if (value === null || value === undefined || value === '') {
      sp.delete(key);
      continue;
    }
    if (Array.isArray(value)) {
      const joined = (value as readonly string[]).filter(Boolean).join(',');
      if (joined) sp.set(key, joined);
      else sp.delete(key);
      continue;
    }
    sp.set(key, String(value));
  }

  if (touchesNonPage && !('page' in patch)) sp.delete('page');
  if (sp.get('page') === '1') sp.delete('page');
  if (sp.get('size') === String(DEFAULT_PAGE_SIZE)) sp.delete('size');
  // A direction without a sort is noise.
  if (!sp.get('sort')) sp.delete('dir');

  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Patch that clears search + every facet but keeps sort and page size. */
export function clearFiltersPatch(params: TableSearchParams): TableParamsPatch {
  const patch: TableParamsPatch = { q: null, page: null };
  for (const key of Object.keys(params.facets)) patch[key] = null;
  return patch;
}
