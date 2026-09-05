import type { ReactNode } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';

interface AdminHeaderProps {
  crumbs: { label: string; href?: string }[];
  actions?: ReactNode;
}

export function AdminHeader({ crumbs, actions }: AdminHeaderProps) {
  // md:rounded-t-xl matches SidebarInset's md:rounded-xl (same --radius-xl).
  // This header is the inset's first child and has a background, so without
  // it the square header paints over the card's rounded top corners.
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b bg-background/95 backdrop-blur md:rounded-t-xl">
      <div className="flex flex-1 items-center gap-2 px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mr-2 data-vertical:h-4 data-vertical:self-auto"
        />
        <Breadcrumb>
          <BreadcrumbList>
            {crumbs.map((c, i) => {
              const isLast = i === crumbs.length - 1;
              return (
                <span key={c.label} className="contents">
                  <BreadcrumbItem className={i === 0 ? 'hidden md:block' : ''}>
                    {isLast ? (
                      <BreadcrumbPage>{c.label}</BreadcrumbPage>
                    ) : c.href ? (
                      <BreadcrumbLink href={c.href}>{c.label}</BreadcrumbLink>
                    ) : (
                      <span>{c.label}</span>
                    )}
                  </BreadcrumbItem>
                  {!isLast && <BreadcrumbSeparator className={i === 0 ? 'hidden md:block' : ''} />}
                </span>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      </div>
      {actions && <div className="flex items-center gap-2 px-4">{actions}</div>}
    </header>
  );
}
