'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

/**
 * Attribute strategy, not class: next-themes writes `data-theme="dark"` /
 * `data-theme="light"` on `<html>`, which is exactly the hook `01-DESIGN.md` §4
 * asks the tokens to key off.
 *
 * Because the tokens are also defined against `prefers-color-scheme` in plain
 * CSS, the page is already correct before next-themes' inline script has run,
 * and stays correct if its JavaScript never arrives at all — which on a 3G
 * connection in Umunnachi is a real state, not a hypothetical one.
 *
 * Light is the default: direct Anambra sun favours a bright screen.
 */
export function ThemeProvider({
  defaultTheme = 'system',
  children,
}: {
  defaultTheme?: ThemePreference;
  children: ReactNode;
}) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme={defaultTheme}
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
