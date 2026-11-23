'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Scroll reveal wrapper. Content below the fold starts sunk and settles
 * into place the first time it enters the viewport (see `.reveal` in
 * globals.css). `delay` staggers siblings in a grid — pass 0/90/180.
 *
 * IntersectionObserver only; no animation dependency. Above-the-fold
 * content should use `.animate-pop-in` instead so it never waits on scroll.
 */
export function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -6% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delay > 0 ? { transitionDelay: `${delay}ms` } : undefined}
      className={`reveal${shown ? 'reveal-visible' : ''}${className ? ` ${className}` : ''}`}
    >
      {children}
    </div>
  );
}
