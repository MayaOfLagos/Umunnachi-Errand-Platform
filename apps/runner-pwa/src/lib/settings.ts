/**
 * The public half of `admin_settings`, as ops set it.
 *
 * `admin_settings_public` is the view `anon` and `authenticated` may read
 * (`20260905000010`); the runner app had no reason to touch it until `/support`
 * needed the three `support.*` keys. Nothing here hardcodes a phone number: if
 * ops clear a key the page shows one fewer way to reach us rather than a number
 * that no longer rings.
 *
 * Server only, `cache()`d per request — the same reason `getRunnerContext` is:
 * a rider on 3G pays for every round trip.
 */
import 'server-only';

import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';
import { formatPhone } from '@/lib/format';
import type { SupportLinks } from '@/lib/support';
import { readTimeZone } from '@/lib/time-zone';

export const getPublicSettings = cache(async function getPublicSettings(): Promise<
  Record<string, unknown>
> {
  const sb = await createServerClient();
  const { data, error } = await sb.from('admin_settings_public').select('key, value');
  if (error) {
    console.warn('[settings] admin_settings_public unreadable:', error.message);
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) if (row.key) out[row.key] = row.value;
  return out;
});

export interface SupportContact {
  /** E.164, ready for `tel:`. Null when ops have not set one. */
  phone: string | null;
  /** Digits only, ready for `wa.me/`. Null when ops have not set one. */
  whatsapp: string | null;
  /** Free text, exactly as ops wrote it — "Mon–Sun 07:00–22:00". */
  hours: string | null;
  /**
   * `support.email`, which holds a sample address until the owner's domain is
   * bought (owner answer F27a, 2026-09-19). Null draws no email option at all
   * — never a `mailto:` on nothing.
   */
  email: string | null;
  /**
   * `support.response_time_text`, the promise in the admin's own words. Null
   * when ops have cleared it, and the line then is not drawn rather than a
   * response time written into a component outliving the people answering.
   */
  responseTime: string | null;
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A Nigerian number in the two shapes a `tel:` link and `wa.me` each want.
 * `0803…` is how everyone here writes it and how it goes into a settings field;
 * `wa.me` takes the country code with no `+`, a `tel:` link wants the `+`.
 */
function phoneParts(raw: string | null): { tel: string | null; wa: string | null } {
  if (!raw) return { tel: null, wa: null };
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = `234${digits.slice(1)}`;
  if (digits.length < 7) return { tel: null, wa: null };
  return { tel: `+${digits}`, wa: digits };
}

/** `tel:` href for the support line, or null when ops have not set one. */
export function telHref(phone: string | null): string | null {
  return phone ? `tel:${phone}` : null;
}

/** `wa.me` href with the message already typed, or null. */
export function whatsappHref(whatsapp: string | null, message?: string): string | null {
  if (!whatsapp) return null;
  const q = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${whatsapp}${q}`;
}

export const getSupportContact = cache(async function getSupportContact(): Promise<SupportContact> {
  const settings = await getPublicSettings();
  const phone = phoneParts(text(settings['support.phone']));
  const whatsapp = phoneParts(text(settings['support.whatsapp']));
  return {
    phone: phone.tel,
    whatsapp: whatsapp.wa,
    hours: text(settings['support.hours']),
    email: text(settings['support.email']),
    responseTime: text(settings['support.response_time_text']),
  };
});

/**
 * The support channels as links a screen can draw, with a WhatsApp message already
 * typed. A channel ops have not set comes back null and its button is not drawn;
 * nothing here, or in any caller, substitutes a number of its own.
 */
export async function getSupportLinks(whatsappMessage?: string): Promise<SupportLinks> {
  const support = await getSupportContact();
  const tel = telHref(support.phone);
  return {
    whatsapp: whatsappHref(support.whatsapp, whatsappMessage),
    tel,
    phoneLabel: tel ? formatPhone(support.phone) : null,
  };
}

// ---------------------------------------------------------------------------
// The platform settings the shell hands to every screen
// ---------------------------------------------------------------------------

/**
 * The public settings this app's copy depends on, resolved once per request.
 * Every field is an admin's, not a constant: the KYC promise a rider is given
 * and the timezone every "today" is measured in (W6, W8).
 */
export interface RunnerPlatformSettings {
  /** `kyc.review_turnaround_text`. Null when ops cleared it: the sentence goes. */
  kycTurnaround: string | null;
  /** `hours.timezone`, resolved and checked against `Intl`. */
  timeZone: string;
}

export const getPlatformSettings = cache(
  async function getPlatformSettings(): Promise<RunnerPlatformSettings> {
    const settings = await getPublicSettings();
    return {
      kycTurnaround: text(settings['kyc.review_turnaround_text']),
      timeZone: readTimeZone(settings),
    };
  },
);
