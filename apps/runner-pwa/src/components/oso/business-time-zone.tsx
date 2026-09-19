'use client';

import type { ReactNode } from 'react';
import { setBusinessTimeZone } from '@/lib/time-zone';

/**
 * Carries `hours.timezone` across the server/client boundary.
 *
 * It wraps the tree rather than sitting beside it so the assignment happens
 * before any child renders — on the server during this request's render, and on
 * the client before hydration formats its first date. Setting a module value in
 * render is idempotent: every render sets the same platform-wide string.
 */
export function BusinessTimeZone({ value, children }: { value: string; children: ReactNode }) {
  setBusinessTimeZone(value);
  return <>{children}</>;
}
