'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';

export type FaqItem = { question: string; answer: string };

/**
 * Single-open FAQ accordion. One answer visible at a time; tapping the
 * open row closes it again. 44px+ rows, `aria-expanded` for screen readers.
 */
export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="divide-ink/5 border-ink/5 shadow-card divide-y rounded-3xl border bg-white">
      {items.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.question}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : i)}
              className={`hover:bg-cream-50 flex min-h-[64px] w-full items-center justify-between gap-4 px-5 py-4 text-left transition first:rounded-t-3xl last:rounded-b-3xl md:px-7 ${
                isOpen ? 'bg-cream-50' : ''
              }`}
            >
              <span className="font-display text-body text-ink md:text-display-sm font-bold">
                {item.question}
              </span>
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full transition-all duration-300 ${
                  isOpen ? 'bg-ink rotate-45 text-white' : 'bg-cream-100 text-ink-soft'
                }`}
              >
                <Plus className="size-4" />
              </span>
            </button>
            <div
              className={`grid transition-all duration-300 ease-out ${
                isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <p className="text-body-sm text-ink-muted max-w-3xl px-5 pb-6 leading-relaxed md:px-7">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
