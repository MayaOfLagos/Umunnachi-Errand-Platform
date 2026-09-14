import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

const sizeClass = {
  sm: { box: 'h-9 w-9 rounded-[10px]', icon: 'h-4 w-4' },
  md: { box: 'h-11 w-11 rounded-xl', icon: 'h-5 w-5' },
  lg: { box: 'h-14 w-14 rounded-2xl', icon: 'h-6 w-6' },
} as const;

/** An icon in a soft square: the vendor card's badge, a category tile's mark. */
export function IconTile({
  icon: Icon,
  size = 'md',
  tint = 'bg-white',
  iconClass = 'text-ink',
  strokeWidth = 2,
  className,
}: {
  icon: LucideIcon;
  size?: keyof typeof sizeClass;
  tint?: string;
  iconClass?: string;
  strokeWidth?: number;
  className?: string;
}) {
  const s = sizeClass[size];
  return (
    <span className={cn('grid shrink-0 place-items-center', s.box, tint, className)}>
      <Icon className={cn(s.icon, iconClass)} strokeWidth={strokeWidth} />
    </span>
  );
}
