'use client';

import { StatusBadge } from '@/components/admin/status-badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { referralFlagMeta } from '../_lib/flags';

export function ReferralFlagBadges({ flags }: { flags: string[] | null | undefined }) {
  if (!flags || flags.length === 0) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {flags.map((flag) => {
        const meta = referralFlagMeta(flag);
        return (
          <Tooltip key={flag}>
            <TooltipTrigger asChild>
              <span>
                <StatusBadge tone="warning">{meta.label}</StatusBadge>
              </span>
            </TooltipTrigger>
            <TooltipContent>{meta.hint}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
