import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function KitSection({
  id,
  title,
  description,
  children,
  className,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className={cn('flex flex-col gap-4', className)}>{children}</CardContent>
    </Card>
  );
}

export function KitLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground font-mono text-[11px] uppercase tracking-wide">
      {children}
    </p>
  );
}
