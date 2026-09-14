import Link from 'next/link';
import type { Route } from 'next';
import { ArrowRight, Send } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';

/**
 * The primary action on the home screen, and the only orange block on it.
 *
 * "Send a runner" is what this app does that nothing else here does. It used to
 * be the fifth category tile, labelled "Zipu m", clipped at 360px. A verb that
 * important gets the loud position; everything around it stays quiet so it can.
 */
export function ErrandCard() {
  return (
    <Link
      href={'/errand/new' as Route}
      className="rounded-xl2 shadow-glow group relative block overflow-hidden bg-gradient-to-br from-orange-400 to-orange-600 p-[18px] text-white transition active:scale-[0.99]"
    >
      <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex items-center gap-3.5">
        <IconTile
          icon={Send}
          size="lg"
          tint="bg-white/15"
          iconClass="text-white"
          strokeWidth={2.2}
        />
        <div className="min-w-0 flex-1">
          <p className="eyebrow text-white/85">Zipu m</p>
          <p className="font-display text-display-md mt-0.5 font-bold">Send a runner</p>
          <p className="text-body-sm mt-0.5 text-white/90">
            Any shop, any street. A runner gets it.
          </p>
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-orange-600 transition group-hover:translate-x-0.5">
          <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
        </span>
      </div>
    </Link>
  );
}
