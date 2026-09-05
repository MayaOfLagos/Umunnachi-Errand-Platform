import Link from 'next/link';
import { Globe, Sparkles } from 'lucide-react';

export function DiasporaHero() {
  return (
    <Link
      href="/errand/new?mode=diaspora"
      className="group relative block overflow-hidden rounded-xl2 bg-gradient-to-br from-diaspora-from via-diaspora-via to-diaspora-to p-5 text-white shadow-float md:p-6"
    >
      <div className="grid-lines pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-8 -left-4 h-24 w-24 rounded-full bg-white/10 blur-2xl" />

      <div className="relative flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur">
          <Globe className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/80">
            <Sparkles className="h-3 w-3" /> Diaspora Mode
          </div>
          <p className="mt-1 font-display text-lg font-bold leading-tight md:text-xl">
            Send an errand home from anywhere in the world.
          </p>
          <p className="mt-1 text-xs text-white/80 md:text-sm">
            Pay in GBP · USD · EUR. Family in Umunnachi gets SMS updates in Igbo + English.
          </p>
        </div>
      </div>

      <div className="relative mt-4 flex items-center justify-between">
        <div className="flex -space-x-1.5">
          {['🇬🇧', '🇺🇸', '🇨🇦', '🇦🇺'].map((f) => (
            <span
              key={f}
              className="grid h-7 w-7 place-items-center rounded-full border-2 border-white/40 bg-white text-sm"
            >
              {f}
            </span>
          ))}
        </div>
        <span className="rounded-full bg-white px-4 py-2 text-xs font-bold text-ink shadow-glow transition group-hover:scale-[1.02]">
          Get started →
        </span>
      </div>
    </Link>
  );
}
