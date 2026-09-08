import { cn } from '@/lib/utils';

/**
 * The bar's logo slot. A vendor's uploaded logo is an `<img>` that fits any shape
 * (max-height 32, width auto, max-width 160, object-fit contain). Without one, the
 * Errand mark + wordmark render in `currentColor`, so light and dark are automatic.
 *
 *   <Logo logoUrl={vendor.logoUrl} name={vendor.displayName} />
 *   <Logo mark />   // the mark alone (mini rail)
 */
export interface LogoProps {
  logoUrl?: string | null;
  name?: string;
  /** Only the square mark — for the collapsed rail. */
  mark?: boolean;
  className?: string;
}

export function ErrandMark({ className }: { className?: string }) {
  // A stall canopy: three scallops over a post. Drawn on a 32 grid.
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      className={cn('size-8 shrink-0', className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="30" height="30" rx="9" className="fill-accent" />
      <path
        d="M7 13.5c0-2 1.5-3.5 3.5-3.5h11c2 0 3.5 1.5 3.5 3.5v.5c0 .6-.4 1-1 1-1.2 0-2-.8-3-.8s-1.8.8-3 .8-2-.8-3-.8-1.8.8-3 .8-2-.8-3-.8c-.6 0-1-.4-1-1v-.2Z"
        className="fill-on-accent"
      />
      <path
        d="M10 15.5V22h12v-6.5"
        className="stroke-on-accent"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M13.5 22v-3.5h5V22"
        className="stroke-on-accent"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Logo({ logoUrl, name = 'Errand', mark = false, className }: LogoProps) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- any vendor upload, any host
      <img
        src={logoUrl}
        alt={name}
        className={cn(
          'block max-h-8 w-auto max-w-40 object-contain',
          mark && 'rounded-control max-h-8 max-w-8 object-cover',
          className,
        )}
      />
    );
  }
  return (
    <span className={cn('text-text inline-flex items-center gap-2.5', className)}>
      <ErrandMark />
      {!mark && (
        <span className="text-[17px] font-bold tracking-[-0.02em]">
          {name === 'Errand' ? 'Errand' : name}
        </span>
      )}
    </span>
  );
}
