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

  useEffect(() => () => { if (debounce.current) clearTimeout(debounce.current); }, []);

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
      placeholder="Search vendors, food, groceries…"
      leftIcon={<Search className="h-5 w-5" />}
      aria-label="Search the shop"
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
            className="pointer-events-auto"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        ) : undefined
      }
      autoFocus
    />
  );
}
