'use client';

import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { VendorCard } from '@/components/vendor-card';
import { vendors } from '@/data/vendors';
import { cn } from '@/lib/cn';

const filters = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food' },
  { id: 'groceries', label: 'Groceries' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'open', label: 'Open now' },
  { id: 'rating', label: 'Top rated' },
] as const;

export default function SearchPage() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');

  const results = useMemo(() => {
    let items = vendors;
    if (filter === 'food' || filter === 'groceries' || filter === 'pharmacy') {
      items = items.filter((v) => v.category === filter);
    }
    if (filter === 'open') items = items.filter((v) => v.isOpen);
    if (filter === 'rating') items = [...items].sort((a, b) => b.rating - a.rating);
    if (q) {
      const term = q.toLowerCase();
      items = items.filter(
        (v) =>
          v.name.toLowerCase().includes(term) ||
          v.tagline.toLowerCase().includes(term) ||
          v.tags.some((t) => t.toLowerCase().includes(term)),
      );
    }
    return items;
  }, [q, filter]);

  return (
    <div className="mx-auto max-w-4xl px-5 pt-4 md:px-8 md:pt-8">
      <h1 className="mb-4 hidden font-display text-3xl font-bold text-ink md:block">Search</h1>

      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search vendors, food, groceries…"
        leftIcon={<Search className="h-5 w-5" />}
        rightIcon={
          q ? (
            <button onClick={() => setQ('')} className="pointer-events-auto">
              <X className="h-4 w-4" />
            </button>
          ) : undefined
        }
        autoFocus
      />

      <div className="scroll-x -mx-5 mt-4 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition',
              filter === f.id
                ? 'bg-ink text-white'
                : 'bg-white text-ink shadow-soft hover:bg-cream-100',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <p className="mt-6 text-sm text-ink-muted">
        {results.length} {results.length === 1 ? 'result' : 'results'}
      </p>

      {results.length === 0 ? (
        <div className="mt-16 rounded-xl2 bg-white p-10 text-center shadow-soft">
          <p className="font-display text-lg font-bold text-ink">Nothing matched</p>
          <p className="mt-1 text-sm text-ink-muted">
            Try a different keyword or clear filters.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 pb-6 md:grid-cols-2 lg:grid-cols-3">
          {results.map((v) => (
            <VendorCard key={v.id} vendor={v} />
          ))}
        </div>
      )}
    </div>
  );
}
