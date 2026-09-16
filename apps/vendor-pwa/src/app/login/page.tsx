import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getSupportLinks } from '@/lib/settings';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  // Signed out, so this reads `admin_settings_public` as anon, which the view allows.
  const support = await getSupportLinks('Hello Errand, I would like a stall on Errand. ');
  return (
    <Suspense fallback={null}>
      <LoginForm support={support} />
    </Suspense>
  );
}
