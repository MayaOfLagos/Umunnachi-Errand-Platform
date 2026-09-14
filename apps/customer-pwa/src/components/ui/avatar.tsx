import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  emoji?: string;
}

const sizeClass = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({ name, size = 'md', className, emoji }: AvatarProps) {
  return (
    <div
      className={cn(
        'shadow-soft grid place-items-center rounded-full bg-gradient-to-br from-orange-400 to-orange-600 font-bold text-white',
        sizeClass[size],
        className,
      )}
    >
      {emoji ?? initials(name)}
    </div>
  );
}
