import type { ReactNode } from 'react';
import { FooterNav } from '@/components/oso/footer-nav';

/**
 * The shell every signed-in screen sits in.
 *
 * It is one column and one nav, and that is the whole of it — no app bar, no
 * sidebar, no logo. This is an instrument cluster, not a dashboard (§1): every
 * pixel of chrome is a pixel not spent on the one thing the rider needs to read
 * at 40km/h.
 *
 * The column is 520px, centred, with 16px gutters (§6), so a desktop reviewer
 * gets a phone-shaped column rather than a stretched page — which also means
 * what you see at 1440 is what a rider sees at 360.
 *
 * `pb-nav` is the bottom padding the footer nav is owed: 84px plus the safe-area
 * inset, so the last row of any page clears it. Every scrollable page inherits
 * it from here; nobody has to remember.
 */
export default function RunnerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <main className="oso-column pb-nav pt-5">{children}</main>
      <FooterNav />
    </div>
  );
}
