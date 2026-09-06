import { Suspense } from 'react';
import { LoginForm } from '@/components/login-form';

// shadcn login-04 page shell. Suspense because LoginForm reads ?next= via
// useSearchParams, which Next requires to be wrapped for static rendering.
export default function LoginPage() {
  return (
    <div className="bg-muted flex min-h-svh flex-col items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-4xl">
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
