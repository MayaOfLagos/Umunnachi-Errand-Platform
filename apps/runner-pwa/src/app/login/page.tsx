import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from './login-form';
import { PageHeaderSkeleton } from '@/components/oso/states';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * The front door. It sits outside the `(runner)` group on purpose — there is no
 * footer nav here, because there is nothing to navigate to until the rider is
 * in.
 *
 * Restyled onto Ọsọ as part of the Tailwind v4 migration: the scaffold version
 * used `@errand/ui` primitives and v3 preset classes (`brand-orange`,
 * `text-gray-900`, `font-display`) that no longer resolve now the preset is
 * gone, so it would have rendered unstyled.
 */
export default function LoginPage() {
  return (
    <main className="oso-column flex min-h-svh flex-col justify-center py-10">
      <Suspense fallback={<PageHeaderSkeleton />}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
