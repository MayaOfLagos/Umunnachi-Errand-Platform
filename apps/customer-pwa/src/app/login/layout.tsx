import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * `/login` is a client component — it drives the OTP form — so it cannot export
 * `metadata` itself. The segment's layout carries the title instead, which is
 * the only reason this file exists; it renders its children and nothing else.
 */
export const metadata: Metadata = { title: 'Sign in · Errand' };

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
