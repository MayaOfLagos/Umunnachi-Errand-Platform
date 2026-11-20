import type { Metadata } from 'next';
import { Sora, Manrope } from 'next/font/google';
import './globals.css';

/**
 * The marketing site's two faces, self-hosted at build by `next/font`.
 *
 * Until the marketing build the stylesheet *named* Poppins and nothing ever
 * loaded it, so every visitor saw their OS default — the same defect the
 * customer rebuild fixed on 2026-09-14. Sora (display) + Manrope (body) keep
 * the public site in the same voice as the product it sells.
 *
 * `latin-ext` is not optional. The Naira sign (U+20A6) sits in Google's
 * `latin-ext` range, and so do the dot-below vowels Igbo needs — ọ ị ụ. The
 * specimen gate (`Afo · Nkwo · Oso · N12,400` in both faces) must pass before
 * anything else ships; fallbacks are Outfit (display) / Figtree (body),
 * verified the same way before use, never assumed.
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
  title: 'Errand — Umunnachi',
  description:
    'Food, groceries and packages delivered around Umunnachi. Send home from anywhere in the world.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${manrope.variable}`}>
      <body className="bg-cream font-body text-ink min-h-screen antialiased">{children}</body>
    </html>
  );
}
