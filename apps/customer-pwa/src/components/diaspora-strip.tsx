import Link from 'next/link';
import type { Route } from 'next';
import { Globe } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';

/**
 * Diaspora mode, as one row.
 *
 * It was a 200px purple hero with four flag emoji, above the categories. It is a
 * real differentiator, so it stays on the home screen — below the stalls, at
 * the height of a row, with the currencies as text. Flags are emoji, and this
 * app does not use emoji.
 */
export function DiasporaStrip() {
  return (
    <Link
      href={'/errand/new?mode=diaspora' as Route}
      className="flex items-center gap-3 rounded-2xl border border-ink/5 bg-purple-50 px-3.5 py-3 transition active:scale-[0.99]"
    >
      <IconTile icon={Globe} size="sm" tint="bg-diaspora-from" iconClass="text-white" />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-ink">Send an errand home from abroad</p>
        <p className="text-caption text-ink-muted">Family gets updates in Igbo + English</p>
      </div>
      <span className="shrink-0 rounded-full border border-ink/5 bg-white px-2 py-1 text-caption font-bold tracking-wide text-ink-soft">
        GBP · USD · EUR
      </span>
    </Link>
  );
}
