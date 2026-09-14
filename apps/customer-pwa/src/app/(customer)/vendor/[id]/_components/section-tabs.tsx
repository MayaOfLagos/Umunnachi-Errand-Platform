'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

export interface SectionTab {
  /** The id of the `<section>` on the page this chip jumps to. */
  id: string;
  label: string;
  count: number;
}

/** Chip 36px + 8px above and below. Kept in one place: the spacer uses it too. */
const BAR_HEIGHT = 52;

/**
 * A stall's sections — Mains, Sides, Drinks; Produce, Staples — as a row of
 * chips that pins to the top of the viewport while you scroll the shelf.
 *
 * Tapping a chip scrolls to its section. The active chip follows the scroll
 * from one IntersectionObserver over the sections rather than a scroll
 * listener, so nothing runs per frame; a tap wins for 700ms so the chip you
 * pressed does not flicker through the sections the smooth scroll passes.
 *
 * It pins with `position: fixed` and a spacer rather than the one
 * `sticky top-0` the design asked for, because sticky cannot work here:
 * `<main>` in the customer layout carries `overflow-x-hidden`, a box whose
 * overflow is not `visible` on one axis computes `auto` on the other, and that
 * makes `main` the scrollport a sticky child sticks inside — a box that never
 * scrolls. Measured, not assumed: a sticky probe inside `main` reads
 * `top: -900px` after a 900px scroll. `overflow-x-clip` on `main` would fix it
 * for the whole app and reduce this to one class; the ask is dated in
 * docs/customer-build/06-REQUESTS.md.
 */
export function SectionTabs({ tabs }: { tabs: SectionTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? '');
  const [pinned, setPinned] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const tappedAt = useRef(0);

  // Pinned once the row's own place in the page has scrolled off the top.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setPinned(!entry?.isIntersecting), {
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Which section is under the bar. The band is the top of the viewport down to
  // a third of it, so the section whose heading has just passed the bar wins.
  useEffect(() => {
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        if (Date.now() - tappedAt.current < 700) return;
        const next = tabs.find((t) => visible.has(t.id));
        if (next) setActive(next.id);
      },
      { rootMargin: `-${BAR_HEIGHT + 12}px 0px -66% 0px`, threshold: 0 },
    );
    for (const tab of tabs) {
      const el = document.getElementById(tab.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [tabs]);

  // Keep the active chip in view when the scroll, not a tap, moved it.
  useEffect(() => {
    const row = scroller.current;
    const chip = row?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!row || !chip) return;
    const left = chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [active]);

  function jump(id: string) {
    tappedAt.current = Date.now();
    setActive(id);
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  if (tabs.length < 2) return null;

  return (
    <>
      <div ref={sentinel} aria-hidden="true" className="h-px" />
      <div className={cn(pinned && 'h-[52px] md:h-auto')}>
        <div
          className={cn(
            'z-30 bg-cream/90 backdrop-blur-lg',
            pinned && 'fixed inset-x-0 top-0 border-b border-ink/5 md:static md:border-0',
          )}
        >
          <nav
            ref={scroller}
            aria-label="Sections"
            className={cn(
              'scroll-x flex gap-2 py-2',
              pinned ? 'px-5 md:px-0' : '-mx-5 px-5 md:mx-0 md:px-0',
            )}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-tab={tab.id}
                onClick={() => jump(tab.id)}
                aria-current={active === tab.id ? 'true' : undefined}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-body-sm font-semibold transition active:scale-95',
                  active === tab.id
                    ? 'border-ink bg-ink text-white'
                    : 'border-ink/10 bg-white text-ink-soft',
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    'tabular-nums',
                    active === tab.id ? 'text-white/60' : 'text-ink-faint',
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>
        </div>
      </div>
    </>
  );
}
