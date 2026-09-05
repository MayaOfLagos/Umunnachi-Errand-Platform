import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';
import type { Category } from '@/data/categories';
import { cn } from '@/lib/cn';

interface CategoryTileProps {
  category: Category;
  variant?: 'grid' | 'row';
}

export function CategoryTile({ category, variant = 'grid' }: CategoryTileProps) {
  const Icon = category.icon;
  const href = (category.slug === 'errand' ? '/errand/new' : `/category/${category.slug}`) as Route;

  if (variant === 'row') {
    return (
      <Link
        href={href}
        className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop"
      >
        <span
          className={cn(
            'grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-soft',
            category.gradient,
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">{category.title}</p>
          <p className="truncate text-[11px] text-ink-muted">{category.tagline}</p>
        </div>
        <ChevronRight className="h-4 w-4 text-ink-faint" />
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className="group relative flex aspect-square flex-col items-start justify-between overflow-hidden rounded-xl2 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop"
    >
      <span
        className={cn(
          'grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-soft transition group-hover:scale-105',
          category.gradient,
        )}
      >
        <Icon className="h-6 w-6" />
      </span>
      <div>
        <p className="text-base font-bold text-ink">{category.title}</p>
        <p className="mt-0.5 text-[11px] leading-tight text-ink-muted line-clamp-2">
          {category.tagline}
        </p>
      </div>
    </Link>
  );
}
