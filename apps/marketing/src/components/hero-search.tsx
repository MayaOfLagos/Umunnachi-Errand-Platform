'use client';

import { useRef, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';

/**
 * The hero search bar. A plain GET form against the customer app's own
 * `/search?q=…` route — no API, no JS fetch, works with JS disabled too.
 * The controlled input only exists to disable the button on empty queries;
 * the suggestion chips below it are progressive enhancement that fill the
 * field (the form still submits the same way).
 */
const SUGGESTIONS = ['Jollof rice', 'Provisions', 'Eke market'];

export function HeroSearch({ action }: { action: string }) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <form
        action={action}
        method="get"
        role="search"
        className="shadow-float ring-ink/5 flex items-center gap-2 rounded-2xl bg-white p-2 pl-4 ring-1 transition focus-within:ring-2 focus-within:ring-orange-500 md:rounded-full md:pl-5"
      >
        <Search className="text-ink-faint size-5 shrink-0" aria-hidden />
        <label htmlFor="hero-search" className="sr-only">
          Search food, groceries and stalls
        </label>
        <input
          ref={inputRef}
          id="hero-search"
          name="q"
          type="search"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Try “rice”, “provisions”, a stall name…"
          className="text-body text-ink placeholder:text-ink-faint min-h-[48px] w-full bg-transparent outline-none"
        />
        <button
          type="submit"
          disabled={value.trim() === ''}
          className="shadow-glow inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-6 text-base font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none md:rounded-full"
        >
          Search <ArrowRight className="size-4" aria-hidden />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-caption font-semibold uppercase tracking-[0.06em] text-white/45">
          Popular
        </span>
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setValue(s);
              inputRef.current?.focus();
            }}
            className="inline-flex min-h-[32px] items-center rounded-full border border-white/15 bg-white/5 px-3.5 text-[13px] font-medium text-white/80 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
