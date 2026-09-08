/**
 * Vendor preferences — the personalisation contract (spec §6). Client-safe:
 * no server imports here; the root layout applies `accentAttributes()` to <html>.
 *
 * Stored on `vendors.preferences` (jsonb):
 *   { accent, theme, logo_path, shop_display_name, compact_tables }
 */
import type { CSSProperties } from 'react';

export const ACCENTS = ['indigo', 'palm', 'ugu', 'ocha', 'uhie'] as const;
export type Accent = (typeof ACCENTS)[number];

export const ACCENT_META: Record<Accent, { label: string; hue: number; note: string }> = {
  indigo: { label: 'Indigo', hue: 280, note: 'Akwete cloth' },
  palm: { label: 'Palm', hue: 40, note: 'Palm oil' },
  ugu: { label: 'Ugu', hue: 150, note: 'The vegetable' },
  ocha: { label: 'Ọcha', hue: 200, note: 'Clean — a cool teal' },
  uhie: { label: 'Uhie', hue: 20, note: 'Camwood red' },
};

export const THEMES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];

export interface VendorPreferences {
  accent: Accent;
  theme: ThemePreference;
  logo_path: string | null;
  shop_display_name: string | null;
  compact_tables: boolean;
}

export const DEFAULT_PREFERENCES: VendorPreferences = {
  accent: 'indigo',
  theme: 'light',
  logo_path: null,
  shop_display_name: null,
  compact_tables: false,
};

function isAccent(v: unknown): v is Accent {
  return typeof v === 'string' && (ACCENTS as readonly string[]).includes(v);
}

function isTheme(v: unknown): v is ThemePreference {
  return typeof v === 'string' && (THEMES as readonly string[]).includes(v);
}

/** Tolerant parse of the jsonb column: unknown keys ignored, bad values → defaults. */
export function parsePreferences(raw: unknown): VendorPreferences {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_PREFERENCES;
  const r = raw as Record<string, unknown>;
  return {
    accent: isAccent(r.accent) ? r.accent : DEFAULT_PREFERENCES.accent,
    theme: isTheme(r.theme) ? r.theme : DEFAULT_PREFERENCES.theme,
    logo_path: typeof r.logo_path === 'string' && r.logo_path ? r.logo_path : null,
    shop_display_name:
      typeof r.shop_display_name === 'string' && r.shop_display_name.trim()
        ? r.shop_display_name.trim()
        : null,
    compact_tables: r.compact_tables === true,
  };
}

/**
 * Attributes for <html>: `data-accent` (the CSS selectors do the work) plus the
 * hue as an inline variable so a future custom hue needs no CSS change. Rendered
 * on the server, so there is no flash.
 */
export function accentAttributes(accent: Accent): {
  'data-accent': Accent;
  style: CSSProperties;
} {
  return {
    'data-accent': accent,
    style: { '--accent-h': String(ACCENT_META[accent].hue) } as CSSProperties,
  };
}
