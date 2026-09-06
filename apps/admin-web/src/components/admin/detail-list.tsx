import type { ReactNode } from 'react';
import { Item, ItemContent, ItemDescription } from '@/components/ui/item';
import { cn } from '@/lib/utils';

export interface DetailListProps {
  /** Columns at `sm` and up (1 on phones). */
  columns?: 1 | 2 | 3;
  children: ReactNode;
  className?: string;
}

/**
 * Key/value facts for detail pages and Sheets, on the `Item` primitive. Server-safe.
 *
 *   <DetailList columns={2}>
 *     <DetailItem label="Customer"><UserChip name={o.customer_name} phone={o.customer_phone} /></DetailItem>
 *     <DetailItem label="Total"><Money kobo={o.total_kobo} /></DetailItem>
 *     <DetailItem label="Address" span>…</DetailItem>
 *   </DetailList>
 */
export function DetailList({ columns = 2, children, className }: DetailListProps) {
  return (
    <dl
      data-slot="detail-list"
      className={cn(
        'grid gap-2',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
        className,
      )}
    >
      {children}
    </dl>
  );
}

export interface DetailItemProps {
  label: ReactNode;
  /** Small note under the value — a caveat, a source, a timestamp. */
  hint?: ReactNode;
  /** Take the full row. */
  span?: boolean;
  children: ReactNode;
  className?: string;
}

export function DetailItem({ label, hint, span = false, children, className }: DetailItemProps) {
  return (
    <Item
      asChild
      variant="muted"
      size="sm"
      className={cn('items-start', span && 'sm:col-span-full', className)}
    >
      <div data-slot="detail-item">
        <ItemContent className="gap-0.5">
          <dt className="text-muted-foreground text-xs leading-normal">{label}</dt>
          <dd className="min-w-0 text-sm leading-snug">{children}</dd>
          {hint && <ItemDescription className="text-xs">{hint}</ItemDescription>}
        </ItemContent>
      </div>
    </Item>
  );
}
