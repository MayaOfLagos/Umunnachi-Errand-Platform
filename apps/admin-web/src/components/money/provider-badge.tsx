import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const LABELS: Record<string, string> = {
  paystack: 'Paystack',
  flutterwave: 'Flutterwave',
  stripe: 'Stripe',
  internal: 'Wallet',
};

export interface ProviderBadgeProps {
  provider: string | null | undefined;
  className?: string;
}

/**
 * Who moved the money. `internal` reads "Wallet" because that is what an operator calls it —
 * no external provider was involved at all.
 */
export function ProviderBadge({ provider, className }: ProviderBadgeProps) {
  if (!provider) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <Badge variant="outline" className={cn('font-normal', className)}>
      {LABELS[provider] ?? provider}
    </Badge>
  );
}

export function providerLabel(provider: string | null | undefined): string {
  if (!provider) return '—';
  return LABELS[provider] ?? provider;
}
