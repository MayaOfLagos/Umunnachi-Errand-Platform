import type { ReactNode } from 'react';
import Image from 'next/image';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * The media area of a grid card.
 *
 * Zero stalls have a logo or a cover today, so the honest default is a tint
 * from the stall's category and an icon — chosen, not missing. The `imageUrl`
 * branch is built now so that the day a stall uploads a photo, the card grows
 * one without a redesign.
 *
 * Only the media layer clips. Overlays come in as children of the outer box,
 * which does not, so a tile can hang 12px over the bottom edge the way the
 * vendor card's does; the card itself clips at its own rounded edge.
 */
interface StageProps {
  ratio: '4/3' | '1/1';
  /** A `bg-*` class, normally `CATEGORY_META[...].accent`. */
  tint: string;
  imageUrl?: string | null;
  alt: string;
  /** Centred fallback glyph. Leave unset when the caller places its own tile. */
  icon?: LucideIcon;
  iconClass?: string;
  /** Closed stall, sold-out item: the stage goes grey, the overlays stay legible. */
  muted?: boolean;
  className?: string;
  children?: ReactNode;
}

export function Stage({
  ratio,
  tint,
  imageUrl,
  alt,
  icon: Icon,
  iconClass,
  muted,
  className,
  children,
}: StageProps) {
  return (
    <div className={cn('relative', ratio === '4/3' ? 'aspect-[4/3]' : 'aspect-square', className)}>
      <div className={cn('absolute inset-0 overflow-hidden', muted && 'opacity-70 saturate-0')}>
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={alt}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-cover"
          />
        ) : (
          <div className={cn('absolute inset-0 grid place-items-center', tint)}>
            {Icon && (
              <Icon className={cn('h-7 w-7', iconClass ?? 'text-ink/40')} strokeWidth={1.75} />
            )}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
