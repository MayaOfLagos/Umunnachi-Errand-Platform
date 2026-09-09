import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import { ServiceWorker } from '@/components/oso/service-worker';
import { ThemeProvider } from '@/components/oso/theme-provider';
import { OsoToaster } from '@/components/oso/toast';
import { APP_NAME, THEME_COLOR } from '@/lib/pwa';
import { cn } from '@/lib/utils';
import './globals.css';

/**
 * One family in two widths (`01-DESIGN.md` §3). That is a performance decision
 * as much as a typographic one: a rider on metered 3G pays for every font file,
 * and Barlow plus Barlow Condensed cover the whole range this app needs.
 *
 * Barlow is a low-contrast grotesk drawn with a transport-signage feel — it
 * reads at a glance and at an angle, which is exactly the job. It is also
 * nothing like the vendor app's Plus Jakarta Sans, which keeps the two products
 * visibly separate.
 *
 * `latin-ext` is not optional here despite the payload cost: the Naira sign
 * (U+20A6) sits in Google's `latin-ext` range (U+20A0-20AB), not in `latin`,
 * which stops at U+00FF. Without it the browser silently substitutes ₦ from a
 * fallback face on every money figure in the app — and this app is nothing but
 * money figures. Only the weights the type scale actually names are loaded.
 */
const barlow = Barlow({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-barlow',
  display: 'swap',
});

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin', 'latin-ext'],
  weight: ['600', '700'],
  variable: '--font-barlow-condensed',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { template: `%s · ${APP_NAME}`, default: APP_NAME },
  description: 'Take jobs, deliver, and get paid — for dispatch riders in Umunnachi.',
  applicationName: APP_NAME,
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Runner' },
  robots: { index: false, follow: false },
};

/**
 * The viewport stays **user-scalable** (§11). The previous scaffold set
 * `maximumScale: 1` and `userScalable: false`, which locks a rider out of
 * zooming into a pickup code on a cracked screen protector in the sun. The type
 * scale is large enough that nobody should need to — but "should not need to"
 * is not a reason to take the ability away.
 *
 * `viewportFit: 'cover'` is what makes `env(safe-area-inset-bottom)` non-zero,
 * which the footer nav and every sticky action depend on.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // suppressHydrationWarning: next-themes writes data-theme on <html> before
  // React hydrates, which is the whole point of it — the tokens are already
  // right on first paint.
  return (
    <html
      lang="en"
      className={cn(barlow.variable, barlowCondensed.variable)}
      suppressHydrationWarning
    >
      <body className="antialiased">
        <ThemeProvider>
          {children}
          <OsoToaster />
          <ServiceWorker />
        </ThemeProvider>
      </body>
    </html>
  );
}
