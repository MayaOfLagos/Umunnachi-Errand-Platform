import type { Metadata, Viewport } from 'next';
import { Sora, Manrope } from 'next/font/google';
import './globals.css';

/**
 * The customer app's two faces, self-hosted at build by `next/font`.
 *
 * Until 2026-09-14 nothing loaded a font here at all: `globals.css` and the
 * Tailwind preset *named* Poppins, and every customer saw whatever their phone
 * ships with. The other three apps had `next/font` from the start.
 *
 * `latin-ext` is not optional. The Naira sign (U+20A6) sits in Google's
 * `latin-ext` range, and so do the dot-below vowels Igbo needs — ọ ị ụ. Without
 * it every price and every market day (Afọ, Nkwọ) is silently set in a
 * fallback face. Both faces were checked against `Afọ · Nkwọ · Ọsọ · ₦12,400`
 * before being chosen (docs/customer-build/01-DESIGN.md).
 *
 * Only the weights the type scale names are loaded.
 */
const sora = Sora({
  subsets: ['latin', 'latin-ext'],
  weight: ['600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Errand · Umunnachi',
  description: 'Hyper-local errands & deliveries in Umunnachi',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Errand',
  },
};

export const viewport: Viewport = {
  themeColor: '#FF7A00',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: browser extensions (Chrome Remote Desktop
    // stamps `__gcrremoteframetoken`, translators stamp their own) add
    // attributes to <html> before React hydrates, and the server cannot have
    // rendered them. The flag covers this one element's attributes only; a
    // real mismatch anywhere below still reports.
    <html lang="en" className={`${sora.variable} ${manrope.variable}`} suppressHydrationWarning>
      <body className="bg-cream font-body text-ink min-h-screen antialiased">{children}</body>
    </html>
  );
}
