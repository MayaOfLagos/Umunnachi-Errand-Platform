'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ComponentProps } from 'react';

// Class strategy: next-themes toggles `class="dark"` on <html>, which is what
// globals.css's `@custom-variant dark (&:is(.dark *))` keys off. The choice is
// persisted in localStorage by next-themes itself; nothing goes to the DB.
//
// Light by default (the approved look); Dark and System are opt-in from the
// header toggle. Flip `defaultTheme` to "system" to follow the OS instead.
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}
