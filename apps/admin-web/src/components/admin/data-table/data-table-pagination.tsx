'use client';

import type * as React from 'react';
import { Label } from '@/components/ui/label';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { PAGE_SIZES, pageCount, visibleRange } from '@/lib/table-search-params';
import { cn } from '@/lib/utils';
import { useDataTable } from './context';

export interface DataTablePaginationProps {
  pageSizes?: readonly number[];
  /** Numbered page links between Previous/Next (hidden on small screens). */
  showPageNumbers?: boolean;
  className?: string;
}

type PageToken = number | 'ellipsis';

/** 1 … 4 [5] 6 … 20 — at most 7 tokens. */
function pageTokens(current: number, count: number): PageToken[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const tokens: PageToken[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(count - 1, current + 1);
  if (start > 2) tokens.push('ellipsis');
  for (let p = start; p <= end; p++) tokens.push(p);
  if (end < count - 1) tokens.push('ellipsis');
  tokens.push(count);
  return tokens;
}

/** Row-count summary, page-size select and page links, all URL-bound. Rendered by `DataTable`. */
export function DataTablePagination({
  pageSizes = PAGE_SIZES,
  showPageNumbers = true,
  className,
}: DataTablePaginationProps) {
  const { table, total, page, size } = useDataTable();
  const { hrefFor, setParams } = useTableSearchParams();

  const count = pageCount(total, size);
  const { from, to } = visibleRange(page, size, total);
  const canPrev = page > 1;
  const canNext = page < count;

  const go = (target: number) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (target < 1 || target > count || target === page) return;
    setParams({ page: target });
  };

  return (
    <div
      data-slot="data-table-pagination"
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <p className="text-muted-foreground text-sm tabular-nums" aria-live="polite">
        {total === 0
          ? 'No results'
          : from === 0
            ? `Page ${page} is past the end · ${total.toLocaleString('en-NG')} ${total === 1 ? 'result' : 'results'}`
            : `Showing ${from}–${to} of ${total.toLocaleString('en-NG')}`}
      </p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <Label
            htmlFor="data-table-page-size"
            className="text-muted-foreground text-xs sm:text-sm"
          >
            Rows per page
          </Label>
          <Select value={String(size)} onValueChange={(v) => table.setPageSize(Number(v))}>
            <SelectTrigger
              id="data-table-page-size"
              size="sm"
              className="w-18"
              aria-label="Rows per page"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              {pageSizes.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Pagination className="mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href={hrefFor({ page: Math.max(1, page - 1) })}
                onClick={go(page - 1)}
                aria-disabled={!canPrev || undefined}
                tabIndex={canPrev ? undefined : -1}
                className={cn(!canPrev && 'pointer-events-none opacity-50')}
              />
            </PaginationItem>

            {showPageNumbers &&
              pageTokens(page, count).map((token, i) =>
                token === 'ellipsis' ? (
                  <PaginationItem key={`e${i}`} className="hidden sm:block">
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={token} className="hidden sm:block">
                    <PaginationLink
                      href={hrefFor({ page: token })}
                      onClick={go(token)}
                      isActive={token === page}
                      aria-label={`Page ${token}`}
                    >
                      {token}
                    </PaginationLink>
                  </PaginationItem>
                ),
              )}

            <PaginationItem className="text-muted-foreground px-1 text-xs tabular-nums sm:hidden">
              {page} / {count}
            </PaginationItem>

            <PaginationItem>
              <PaginationNext
                href={hrefFor({ page: Math.min(count, page + 1) })}
                onClick={go(page + 1)}
                aria-disabled={!canNext || undefined}
                tabIndex={canNext ? undefined : -1}
                className={cn(!canNext && 'pointer-events-none opacity-50')}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </div>
  );
}
