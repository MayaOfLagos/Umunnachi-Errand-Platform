/**
 * The public half of `admin_settings`, as ops set it.
 *
 * `admin_settings_public` is the view `anon` and `authenticated` may read
 * (`20260905000010`); the vendor app had no reason to touch it until `/support`
 * needed the three `support.*` keys. Nothing here hardcodes a phone number: if
 * ops clear a key the page shows one fewer way to reach us rather than a number
 * that no longer rings.
 *
 * Server only, `cache()`d per request in the same shape as `getVendorContext`.
 */
import 'server-only';

import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';
import { formatPhone } from '@/lib/format';
import type { SupportLinks } from '@/lib/support';
import { readTimeZone } from '@/lib/time-zone';
import type { PlatformSettings } from '@/lib/settings-shape';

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
 * `0803…` is the way everyone here writes it and the way it goes into a
 * settings field; `wa.me` only accepts the country code with no `+`, and a
 * `tel:` link wants the `+`. One parse, both answers.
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
 * The public settings this app's copy depends on, resolved once per request and
 * published through the shell so no component reads a key of its own.
 *
 * Every list here is the admin's, not a constant: `billing.vendor_feature_keys`
 * is the universe a plan may sell, and the two lock lists are what a lapse and
 * the platform percentage actually withhold (W4). They were three copies of the
 * same four words in `lapse-banner.tsx` and `billing/_lib/copy.ts`, so an admin
 * unticking `branding` from the lock list left every stall still being told it
 * was paused.
 */

export type { PlatformSettings };

function keyList(value: unknown): string[] {
  // An admin's empty list is an empty list — never the app's own idea of one.
  return Array.isArray(value) ? value.filter((k): k is string => typeof k === 'string') : [];
}

export const getPlatformSettings = cache(
  async function getPlatformSettings(): Promise<PlatformSettings> {
    const settings = await getPublicSettings();
    return {
      kycTurnaround: text(settings['kyc.review_turnaround_text']),
      featureKeys: keyList(settings['billing.vendor_feature_keys']),
      lockedWhenLapsed: keyList(settings['billing.locked_features_when_lapsed']),
      lockedOnPlatformPct: keyList(settings['billing.locked_features_on_platform_pct']),
      timeZone: readTimeZone(settings),
      marketEpoch: text(settings['market.eke_epoch_date']),
    };
  },
);
