import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight, Globe } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';

/**
 * Diaspora mode, as one row.
 *
 * It was a 200px purple hero with four flag emoji, above the categories. It is a
 * real differentiator, so it stays on the home screen — below the stalls, at
 * the height of a row, with the currencies as text. Flags are emoji, and this
 * app does not use emoji.
 *
 * The currency pill is 105px and it was taking them from the row's only line
 * of copy: at 360px it left the sentence 125px, so a row the design calls slim
 * was four wrapped lines and 92px tall — 126px at 320. The two lines of copy
 * are the row (the sentence is 209px and now fits one line from 360 up), the
 * chevron is the arrow the design asks for and never had, and the currencies
 * come back at `sm`, where 255px is going spare.
 */
export function DiasporaStrip() {
  return (
    <Link
      href={'/errand/new?mode=diaspora' as Route}
      className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-purple-50 px-3.5 py-3 transition active:scale-[0.99]"
    >
      <IconTile icon={Globe} size="sm" tint="bg-diaspora-from" iconClass="text-white" />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm text-ink font-semibold">Send an errand home from abroad</p>
        <p className="text-caption text-ink-muted">Family gets updates in Igbo + English</p>
      </div>
      <span className="border-ink/5 text-caption text-ink-soft hidden shrink-0 rounded-full border bg-white px-2 py-1 font-bold tracking-wide sm:inline-flex">
        GBP · USD · EUR
      </span>
      <ChevronRight className="text-ink-faint h-4 w-4 shrink-0" />
    </Link>
  );
}
