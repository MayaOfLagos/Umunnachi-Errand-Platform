import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  // Pages set `metadata.title = 'Live orders'` and get "Live orders · Errand Admin".
  title: { template: '%s · Errand Admin', default: 'Errand Admin' },
  description: 'Ops dashboard for the Umunnachi Errand Platform',
  applicationName: 'Errand Admin',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // suppressHydrationWarning: next-themes sets class="dark" on <html> before
  // React hydrates, which would otherwise be flagged as a mismatch.
  return (
    <html lang="en" className={cn('font-sans', geist.variable)} suppressHydrationWarning>
      <body className="bg-background text-foreground min-h-screen antialiased">
        <ThemeProvider>
          <TooltipProvider delayDuration={300}>
            {/* Base UI toast manager — `toast.add(...)` from '@/components/ui/toast' anywhere. */}
            <Toaster>{children}</Toaster>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
