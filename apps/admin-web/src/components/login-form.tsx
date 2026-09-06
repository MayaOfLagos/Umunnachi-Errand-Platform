'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { BadgeCheckIcon, Loader2Icon } from 'lucide-react';
import { cn } from 'cn';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPassword } from '@errand/api-client/auth';

// shadcn login-04 block (form + side panel in one card), wired to Supabase
// email + password. Edits from the block: social buttons, "Sign up" and
// "Forgot password" removed (admins are provisioned by the CLI, there is no
// self-service reset yet); the placeholder image is a brand panel.

export function LoginForm({ className, ...props }: React.ComponentProps<'div'>) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const supabase = createBrowserClient();
      const { error: err } = await signInWithPassword(supabase, email.trim(), password);
      if (err) {
        setError(
          err.message === 'Invalid login credentials' ? 'Wrong email or password.' : err.message,
        );
        return;
      }
      router.push(next as Route);
      router.refresh();
    });
  }

  return (
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="grid p-0 md:grid-cols-2">
          <form onSubmit={onSubmit} className="p-6 md:p-8">
            <FieldGroup>
              <div className="flex flex-col items-center gap-2 text-center">
                <span
                  aria-hidden
                  className="bg-primary text-primary-foreground mb-1 grid size-10 place-items-center rounded-lg md:hidden"
                >
                  <BadgeCheckIcon className="size-5" />
                </span>
                <h1 className="text-2xl font-bold">Welcome back</h1>
                <p className="text-muted-foreground text-balance">
                  Sign in to the Errand ops dashboard
                </p>
              </div>

              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@errand.ng"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={pending}
                  aria-invalid={error ? true : undefined}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={pending}
                  aria-invalid={error ? true : undefined}
                />
                {error && <FieldError>{error}</FieldError>}
              </Field>

              <Field>
                <Button type="submit" disabled={pending}>
                  {pending && <Loader2Icon className="animate-spin" />}
                  {pending ? 'Signing in…' : 'Sign in'}
                </Button>
              </Field>

              <FieldDescription className="text-center">
                No self-signup. Accounts are provisioned by an existing admin.
              </FieldDescription>
            </FieldGroup>
          </form>

          {/* Brand panel in place of the block's placeholder image. */}
          <div className="bg-muted/60 relative hidden overflow-hidden border-l md:flex md:flex-col md:justify-between md:p-8">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-[size:20px_20px] opacity-70"
            />
            <div
              aria-hidden
              className="bg-primary/10 pointer-events-none absolute -right-24 -top-24 size-72 rounded-full blur-3xl"
            />
            <div
              aria-hidden
              className="bg-chart-2/15 pointer-events-none absolute -bottom-28 -left-20 size-72 rounded-full blur-3xl"
            />

            <div className="relative flex items-center gap-3">
              <span className="bg-primary text-primary-foreground grid size-10 place-items-center rounded-lg">
                <BadgeCheckIcon className="size-5" />
              </span>
              <div className="grid leading-tight">
                <span className="font-semibold">Errand</span>
                <span className="text-muted-foreground text-xs">Ops · Admin</span>
              </div>
            </div>

            <div className="relative space-y-3">
              <p className="text-balance text-3xl font-semibold tracking-tight">Errands, done.</p>
              <p className="text-muted-foreground max-w-xs text-pretty text-sm">
                Live orders, dispatch, runners and money for Umunnachi, in one place.
              </p>
            </div>

            <p className="text-muted-foreground relative text-xs">
              Umunnachi · Anambra State · Africa/Lagos
            </p>
          </div>
        </CardContent>
      </Card>

      <FieldDescription className="px-6 text-center">
        Restricted system. Sign-ins and changes are recorded in the audit log.
      </FieldDescription>
    </div>
  );
}
