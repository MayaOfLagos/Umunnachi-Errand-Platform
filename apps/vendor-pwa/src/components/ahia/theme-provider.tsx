'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';
import type { ThemePreference } from '@/lib/preferences';

/**
 * Class strategy: next-themes toggles `class="dark"` on <html>, which the tokens key
 * off. `defaultTheme` comes from the vendor's saved preferences (root layout) so a
 * fresh browser opens in the stall's chosen theme; the user-menu segment updates
 * both next-themes and the preference.
 */
export function ThemeProvider({
  defaultTheme = 'light',
  children,
}: {
  defaultTheme?: ThemePreference;
  children: ReactNode;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme={defaultTheme}
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
