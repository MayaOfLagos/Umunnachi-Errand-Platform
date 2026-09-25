/**
 * Validation for the type-aware settings editor.
 *
 * The editor keeps a *draft* — the shape the inputs work in (strings, a list of
 * strings, key/value pairs) — and this module turns a draft into the JSON value
 * `admin_update_setting` expects, or into a plain-English error. One zod schema
 * per value type; the registry in `components/settings/key-meta.ts` says which
 * type a key uses.
 *
 * Kobo is the one asymmetry worth naming: the operator types naira, the
 * database stores kobo, and the conversion happens here so nothing else has to
 * remember it.
 */

import { z } from 'zod';
import type { SettingValueType } from '@/components/settings/key-meta';

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export type ParseResult = { ok: true; value: Json } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Draft shapes
// ---------------------------------------------------------------------------

export type Draft =
  | { kind: 'scalar'; text: string }
  | { kind: 'boolean'; on: boolean }
  | { kind: 'list'; items: string[] }
  | { kind: 'map'; entries: { key: string; value: string }[] }
  /** A set of ticks out of a fixed vocabulary. */
  | { kind: 'checked'; values: string[] }
  | { kind: 'json'; text: string };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const TZ_RE = /^[A-Za-z][A-Za-z_+-]*\/[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z][A-Za-z0-9_+-]*)?$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
/** A bare domain: labels of letters, digits and hyphens, at least one dot, no scheme. */
const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i;

/**
 * Clearing a setting sends the empty STRING, never a JSON null:
 * `admin_update_setting` refuses a SQL NULL and PostgREST turns a JSON `null`
 * body into exactly that, so `null` can never reach the row (DB-2 finding,
 * 2026-09-19). Every reader treats anything that is not a number as "not set".
 */
export const CLEARED: Json = '';

/** True when this value is "not set", whichever of the two shapes it arrived in. */
export function isCleared(value: unknown): boolean {
  return value === '' || value === null || value === undefined;
}

function emptyMeans(type: SettingValueType): string | null {
  return 'emptyMeans' in type ? (type.emptyMeans ?? null) : null;
}

// ---------------------------------------------------------------------------
// value → draft
// ---------------------------------------------------------------------------

export function draftFromValue(type: SettingValueType, value: unknown): Draft {
  switch (type.kind) {
    case 'boolean':
      return { kind: 'boolean', on: value === true };

    case 'kobo':
      return {
        kind: 'scalar',
        text: typeof value === 'number' ? String(round2(value / 100)) : '',
      };

    case 'percent':
    case 'multiplier':
    case 'integer':
      return { kind: 'scalar', text: typeof value === 'number' ? String(value) : '' };

    case 'time':
    case 'text':
    case 'phone':
    case 'timezone':
    case 'date':
    case 'email':
    case 'domain':
    case 'choice':
      return { kind: 'scalar', text: typeof value === 'string' ? value : '' };

    case 'numberList':
      return {
        kind: 'list',
        items: Array.isArray(value) ? value.map((v) => String(v)) : [],
      };

    case 'koboList':
      return {
        kind: 'list',
        items: Array.isArray(value)
          ? value.map((v) => (typeof v === 'number' ? String(round2(v / 100)) : String(v)))
          : [],
      };

    case 'checklist':
      return {
        kind: 'checked',
        values: Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [],
      };

    case 'map': {
      const obj = isRecord(value) ? value : {};
      const known = type.entries.map((k) => ({
        key: k,
        value: entryToText(type.entryType, obj[k]),
      }));
      const extra = Object.keys(obj)
        .filter((k) => !type.entries.includes(k))
        .map((k) => ({ key: k, value: entryToText(type.entryType, obj[k]) }));
      return { kind: 'map', entries: [...known, ...extra] };
    }

    case 'villageMultipliers': {
      const obj = isRecord(value) ? value : {};
      return {
        kind: 'map',
        entries: Object.keys(obj)
          .sort()
          .map((k) => ({ key: k, value: String(obj[k] ?? '') })),
      };
    }

    default:
      return { kind: 'json', text: JSON.stringify(value ?? null, null, 2) };
  }
}

function entryToText(entryType: 'kobo' | 'percent' | 'weight', v: unknown): string {
  if (typeof v !== 'number') return '';
  return entryType === 'kobo' ? String(round2(v / 100)) : String(v);
}

// ---------------------------------------------------------------------------
// draft → value (validated)
// ---------------------------------------------------------------------------

export function valueFromDraft(type: SettingValueType, draft: Draft): ParseResult {
  switch (type.kind) {
    case 'boolean':
      return draft.kind === 'boolean'
        ? { ok: true, value: draft.on }
        : fail('Expected an on/off value.');

    case 'kobo': {
      if (draft.kind !== 'scalar') return fail('Expected an amount.');
      if (draft.text.trim() === '' && emptyMeans(type)) return { ok: true, value: CLEARED };
      const naira = toNumber(draft.text);
      if (naira === null) return fail('Enter an amount in naira, digits only.');
      const schema = z
        .number()
        .min(type.minNaira ?? 0, `Cannot be less than ₦${(type.minNaira ?? 0).toLocaleString()}.`)
        .max(
          type.maxNaira ?? 10_000_000,
          `That looks too high. The most this setting accepts is ₦${(type.maxNaira ?? 10_000_000).toLocaleString()}.`,
        );
      const parsed = schema.safeParse(naira);
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: Math.round(parsed.data * 100) };
    }

    case 'percent': {
      if (draft.kind !== 'scalar') return fail('Expected a percentage.');
      const n = toNumber(draft.text);
      if (n === null) return fail('Enter a percentage, for example 2.5.');
      const parsed = z
        .number()
        .min(type.min ?? 0, `Cannot be below ${type.min ?? 0}%.`)
        .max(type.max ?? 100, `Cannot be above ${type.max ?? 100}%.`)
        .safeParse(round2(n));
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'multiplier': {
      if (draft.kind !== 'scalar') return fail('Expected a multiplier.');
      const n = toNumber(draft.text);
      if (n === null) return fail('Enter a multiplier, for example 1.3.');
      const parsed = z
        .number()
        .min(type.min ?? 1, `A multiplier below ${type.min ?? 1} would discount the fee.`)
        .max(type.max ?? 5, `A multiplier above ${type.max ?? 5} is almost certainly a typo.`)
        .safeParse(round2(n));
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'integer': {
      if (draft.kind !== 'scalar') return fail('Expected a whole number.');
      if (draft.text.trim() === '' && emptyMeans(type)) return { ok: true, value: CLEARED };
      const n = toNumber(draft.text);
      if (n === null) return fail('Enter a whole number.');
      const parsed = z
        .number()
        .int('Enter a whole number, with no decimal point.')
        .min(type.min ?? 0, `Cannot be below ${type.min ?? 0}${type.unit ? ` ${type.unit}` : ''}.`)
        .max(
          type.max ?? Number.MAX_SAFE_INTEGER,
          `Cannot be above ${type.max ?? 0}${type.unit ? ` ${type.unit}` : ''}.`,
        )
        .safeParse(n);
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'time': {
      if (draft.kind !== 'scalar') return fail('Expected a time.');
      if (draft.text.trim() === '' && emptyMeans(type)) return { ok: true, value: CLEARED };
      const parsed = z
        .string()
        .regex(TIME_RE, 'Use a 24-hour time such as 06:00 or 22:30.')
        .safeParse(draft.text.trim());
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'phone': {
      if (draft.kind !== 'scalar') return fail('Expected a phone number.');
      if (draft.text.trim() === '' && emptyMeans(type)) return { ok: true, value: CLEARED };
      const parsed = z
        .string()
        .regex(PHONE_RE, 'Use the full international form, for example +2348012345678.')
        .safeParse(draft.text.trim().replace(/[\s-]/g, ''));
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'timezone': {
      if (draft.kind !== 'scalar') return fail('Expected a timezone.');
      const parsed = z
        .string()
        .regex(TZ_RE, 'Use an IANA timezone name such as Africa/Lagos.')
        .safeParse(draft.text.trim());
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'text': {
      if (draft.kind !== 'scalar') return fail('Expected some text.');
      if (draft.text.trim() === '' && emptyMeans(type)) return { ok: true, value: CLEARED };
      const parsed = z
        .string()
        .trim()
        .min(1, 'This cannot be blank.')
        .max(type.maxLength ?? 200, `Keep it under ${type.maxLength ?? 200} characters.`)
        .safeParse(draft.text);
      if (!parsed.success) return fail(firstIssue(parsed.error));
      return { ok: true, value: parsed.data };
    }

    case 'date': {
      if (draft.kind !== 'scalar') return fail('Expected a date.');
      const text = draft.text.trim();
      if (!DATE_RE.test(text)) return fail('Pick a date — it is stored as YYYY-MM-DD.');
      if (Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return fail('That is not a real date.');
      if (type.min && text < type.min) return fail(`Cannot be before ${type.min}.`);
      if (type.max && text > type.max) return fail(`Cannot be after ${type.max}.`);
      return { ok: true, value: text };
    }

    case 'email': {
      if (draft.kind !== 'scalar') return fail('Expected an email address.');
      const text = draft.text.trim();
      if (text === '') {
        return emptyMeans(type)
          ? { ok: true, value: CLEARED }
          : fail('Enter an email address, for example help@example.com.');
      }
      if (!EMAIL_RE.test(text))
        return fail('That is not an email address — it needs an @ and a domain.');
      if (text.length > 254) return fail('That address is too long.');
      return { ok: true, value: text.toLowerCase() };
    }

    case 'domain': {
      if (draft.kind !== 'scalar') return fail('Expected a domain.');
      const text = draft.text
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/, '');
      if (text === '') {
        return emptyMeans(type)
          ? { ok: true, value: CLEARED }
          : fail('Enter a domain, for example errand.example.');
      }
      if (text.includes('@')) return fail('A domain only — no @ and no address in front of it.');
      if (!DOMAIN_RE.test(text))
        return fail(
          'That is not a domain. Write it bare, like errand.example — no https:// and no path.',
        );
      return { ok: true, value: text.toLowerCase() };
    }

    case 'choice': {
      if (draft.kind !== 'scalar') return fail('Expected one of the options.');
      const text = draft.text.trim();
      const allowed = type.options.map((o) => o.value);
      if (!allowed.includes(text)) {
        return fail(`Pick one of ${type.options.map((o) => o.label).join(' or ')}.`);
      }
      return { ok: true, value: text };
    }

    case 'numberList': {
      if (draft.kind !== 'list') return fail('Expected a list of numbers.');
      const texts = draft.items.map((t) => t.trim()).filter((t) => t !== '');
      if (texts.length === 0) {
        return type.allowEmpty ? { ok: true, value: [] } : fail('Add at least one value.');
      }
      const numbers: number[] = [];
      for (const t of texts) {
        const n = toNumber(t);
        if (n === null) return fail(`"${t}" is not a number.`);
        numbers.push(n);
      }
      const parsed = z
        .array(
          z
            .number()
            .int('Every value must be a whole number.')
            .min(type.min ?? 1, `Every value must be at least ${type.min ?? 1}.`)
            .max(type.max ?? 1000, `Every value must be ${type.max ?? 1000} or less.`),
        )
        .min(1, 'Add at least one value.')
        .max(type.maxItems ?? 10, `At most ${type.maxItems ?? 10} values.`)
        .safeParse(numbers);
      if (!parsed.success) return fail(firstIssue(parsed.error));
      if (type.ascending) {
        for (let i = 1; i < parsed.data.length; i++) {
          const prev = parsed.data[i - 1] as number;
          const cur = parsed.data[i] as number;
          if (cur <= prev) return fail('Each value must be larger than the one before it.');
        }
      }
      return { ok: true, value: parsed.data };
    }

    case 'koboList': {
      if (draft.kind !== 'list') return fail('Expected a list of amounts.');
      const texts = draft.items.map((t) => t.trim()).filter((t) => t !== '');
      if (texts.length === 0) {
        return type.allowEmpty ? { ok: true, value: [] } : fail('Add at least one amount.');
      }
      const kobo: number[] = [];
      for (const t of texts) {
        const naira = toNumber(t);
        if (naira === null) return fail(`"${t}" is not an amount. Type it in naira, digits only.`);
        if (naira < (type.minNaira ?? 0))
          return fail(`Every amount must be at least ₦${(type.minNaira ?? 0).toLocaleString()}.`);
        if (naira > (type.maxNaira ?? 1_000_000))
          return fail(
            `Every amount must be ₦${(type.maxNaira ?? 1_000_000).toLocaleString()} or less.`,
          );
        kobo.push(Math.round(naira * 100));
      }
      if (kobo.length > (type.maxItems ?? 8))
        return fail(`At most ${type.maxItems ?? 8} amounts — more than that is a wall of buttons.`);
      if (type.ascending) {
        for (let i = 1; i < kobo.length; i++) {
          if ((kobo[i] as number) <= (kobo[i - 1] as number))
            return fail('List them lowest first, each one larger than the last.');
        }
      }
      return { ok: true, value: kobo };
    }

    case 'checklist': {
      if (draft.kind !== 'checked') return fail('Expected a set of ticks.');
      const values = Array.from(new Set(draft.values.map((v) => v.trim()).filter(Boolean))).sort();
      if (values.length === 0 && !type.allowEmpty) return fail('Tick at least one.');
      return { ok: true, value: values };
    }

    case 'map': {
      if (draft.kind !== 'map') return fail('Expected a set of values.');
      const out: Record<string, Json> = {};
      for (const { key, value } of draft.entries) {
        const name = key.trim();
        if (name === '') continue;
        const n = toNumber(value);
        if (n === null) return fail(`Enter a number for "${name.replace(/_/g, ' ')}".`);
        if (type.entryType === 'kobo') {
          const parsed = z
            .number()
            .min(0, 'Amounts cannot be negative.')
            .max(10_000_000, 'That amount is too high.')
            .safeParse(n);
          if (!parsed.success) return fail(firstIssue(parsed.error));
          out[name] = Math.round(parsed.data * 100);
        } else if (type.entryType === 'percent') {
          const parsed = z
            .number()
            .int('Refund percentages are whole numbers.')
            .min(0, 'A refund cannot be below 0%.')
            .max(100, 'A refund cannot be above 100%.')
            .safeParse(n);
          if (!parsed.success) return fail(firstIssue(parsed.error));
          out[name] = parsed.data;
        } else {
          const max = type.entryMax ?? 100;
          const parsed = z
            .number()
            .min(0, 'Values cannot be negative.')
            .max(
              max,
              max === 100
                ? 'A weight above 100 drowns out every other signal.'
                : `Cannot be above ${max}. A distance band is worth 1,000, so anything higher would let a grade beat being nearer.`,
            )
            .safeParse(round2(n));
          if (!parsed.success) return fail(firstIssue(parsed.error));
          out[name] = parsed.data;
        }
      }
      const missing = type.entries.filter((k) => !(k in out));
      if (missing.length > 0) {
        return fail(`Give a value for ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}.`);
      }
      return { ok: true, value: out };
    }

    case 'villageMultipliers': {
      if (draft.kind !== 'map') return fail('Expected village multipliers.');
      const out: Record<string, Json> = {};
      for (const { key, value } of draft.entries) {
        const name = key.trim();
        // Dropping an unnamed row silently would lose the operator's edit.
        if (name === '') return fail('Pick a village for every row, or remove the empty one.');
        if (name in out) return fail(`${name} is listed twice.`);
        const n = toNumber(value);
        if (n === null) return fail(`Enter a multiplier for ${name}, for example 1.5.`);
        const parsed = z
          .number()
          .min(type.min ?? 1, `A multiplier below ${type.min ?? 1} would discount ${name}.`)
          .max(type.max ?? 5, `A multiplier above ${type.max ?? 5} is almost certainly a typo.`)
          .safeParse(round2(n));
        if (!parsed.success) return fail(firstIssue(parsed.error));
        out[name] = parsed.data;
      }
      return { ok: true, value: out };
    }

    default: {
      if (draft.kind !== 'json') return fail('Expected JSON.');
      const text = draft.text.trim();
      if (text === '') return fail('Enter a JSON value, for example {} or 12.');
      try {
        return { ok: true, value: JSON.parse(text) as Json };
      } catch (e) {
        return fail(`That is not valid JSON — ${(e as Error).message}`);
      }
    }
  }
}

/** The note field on a proposal: optional, but capped so audit rows stay readable. */
export const noteSchema = z.string().trim().max(280, 'Keep the note under 280 characters.');

/** The rejection note is required — an operator needs to know why. */
export const rejectionNoteSchema = z
  .string()
  .trim()
  .min(3, 'Say why you are rejecting this, in a few words at least.')
  .max(280, 'Keep the note under 280 characters.');

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function fail(error: string): ParseResult {
  return { ok: false, error };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'That value is not allowed.';
}

function toNumber(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '');
  if (trimmed === '') return null;
  if (!/^-?\d*\.?\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * True when the two JSON values are the same — mirrors the RPC's
 * `is not distinct from`, which compares jsonb semantically. Postgres stores
 * jsonb keys in its own order (shortest first, then alphabetically), so a plain
 * `JSON.stringify` comparison would call an unchanged object "changed"; keys are
 * sorted before comparing.
 *
 * `""` and JSON null are the same thing here, deliberately: both read as "not
 * set" everywhere, and a key that ships as null (`referral.pending_expiry_days`)
 * would otherwise offer a Save that changed nothing an app could see.
 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isCleared(a) && isCleared(b)) return true;
  return canonical(a ?? null) === canonical(b ?? null);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
