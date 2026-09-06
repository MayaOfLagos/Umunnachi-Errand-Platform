import type { ReactNode } from 'react';
import { AdminHeader } from '@/components/admin-header';
import { cn } from '@/lib/utils';

export interface PageShellProps {
  /** Breadcrumb trail for the sticky header: `[{ label: 'Commerce' }, { label: 'Vendors' }]`. */
  crumbs: { label: string; href?: string }[];
  /** Controls that live in the sticky header (left of the theme/bell/user cluster). */
  headerActions?: ReactNode;
  /** Extra classes on the padded content column. */
  className?: string;
  children: ReactNode;
}

/**
 * The house page frame: `AdminHeader` + the padded, gapped content column every page
 * uses. Server-safe; put a `PageHeader` first inside it.
 *
 *   <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]}>
 *     <PageHeader title="Vendors" … />
 *     …
 *   </PageShell>
 */
export function PageShell({ crumbs, headerActions, className, children }: PageShellProps) {
  return (
    <>
      <AdminHeader crumbs={crumbs} actions={headerActions} />
      <div
        data-slot="page-shell"
        className={cn('flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6', className)}
      >
        {children}
      </div>
    </>
  );
}
