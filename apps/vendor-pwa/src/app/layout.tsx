import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { ThemeProvider } from '@/components/ahia/theme-provider';
import { ServiceWorker } from '@/components/ahia/service-worker';
import { AhiaToaster } from '@/components/ahia/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { accentAttributes } from '@/lib/preferences';
import { APP_NAME, THEME_COLOR } from '@/lib/pwa';
import { cn } from '@/lib/utils';
import { getVendorPreferences } from '@/lib/vendor';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  // Pages set `metadata.title = 'Orders'` and get "Orders · Errand Vendor".
  title: { template: `%s · ${APP_NAME}`, default: APP_NAME },
  description: 'Run your stall or kitchen on Errand',
  applicationName: APP_NAME,
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: APP_NAME },
  robots: { index: false, follow: false },
};

// User zoom stays allowed: no maximumScale, no userScalable:false (spec §3 Phone).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The vendor's accent + theme, applied on the server so there is no flash. Signed-out
  // routes (login) get the defaults.
  const prefs = await getVendorPreferences();
  const accent = accentAttributes(prefs.accent);

  // suppressHydrationWarning: next-themes sets class="dark" on <html> before React hydrates.
  return (
    <html
      lang="en"
      className={cn(jakarta.variable)}
      data-accent={accent['data-accent']}
      style={accent.style}
      suppressHydrationWarning
    >
      <body className="bg-canvas text-text min-h-svh antialiased">
        <ThemeProvider defaultTheme={prefs.theme}>
          <TooltipProvider delayDuration={300}>
            {children}
            <AhiaToaster />
            <ServiceWorker />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
