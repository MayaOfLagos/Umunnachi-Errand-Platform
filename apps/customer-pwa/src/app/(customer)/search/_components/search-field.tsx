'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

/**
 * The search box. The results are rendered on the server from the `q` query
 * parameter, so this component's only job is to keep the URL in step with what
 * is typed — which also means a search is a link you can share, a back button
 * works, and `loading.tsx` shows a real skeleton while the query runs.
 *
 * It is drawn as the 52px field the header wears, because on every other screen
 * this is the box a customer tapped to get here and it must not change shape
 * underneath them.
 */
export function SearchField({ initialTerm }: { initialTerm: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(initialTerm);
  const [isPending, startTransition] = useTransition();
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The URL can change without us (back button, a tapped suggestion).
  useEffect(() => {
    setValue(initialTerm);
  }, [initialTerm]);

  useEffect(
    () => () => {
      if (debounce.current) clearTimeout(debounce.current);
    },
    [],
  );

  function push(next: string) {
    const query = new URLSearchParams(params.toString());
    if (next.trim()) query.set('q', next.trim());
    else query.delete('q');
    const qs = query.toString();
    startTransition(() => {
      router.replace((qs ? `${pathname}?${qs}` : pathname) as Route, { scroll: false });
    });
  }

  function onChange(next: string) {
    setValue(next);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => push(next), 250);
  }

  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="What do you need today?"
      leftIcon={<Search className="h-5 w-5" strokeWidth={2.2} />}
      aria-label="Search the shop"
      className="border-ink/5 shadow-soft h-[52px] rounded-2xl"
      rightIcon={
        isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-label="Searching" />
        ) : value ? (
          <button
            type="button"
            onClick={() => {
              setValue('');
              if (debounce.current) clearTimeout(debounce.current);
              push('');
            }}
            className="bg-cream-100 text-ink-muted pointer-events-auto grid h-7 w-7 place-items-center rounded-full"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        ) : undefined
      }
      autoFocus
    />
  );
}
