'use client';

import * as React from 'react';
import { Button, type buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ahia/toast';
import type { ActionResult } from '@/lib/actions-types';
import type { VariantProps } from 'class-variance-authority';

export interface ActionButtonProps extends VariantProps<typeof buttonVariants> {
  run: () => Promise<ActionResult<unknown>>;
  children: React.ReactNode;
  successTitle?: string;
  successDescription?: string;
  errorTitle?: string;
  onDone?: () => void;
  className?: string;
  disabled?: boolean;
}

/**
 * A non-destructive mutation button: Accept, Start preparing, Ready for pickup — anything
 * that goes straight through `vendorAction` without a `ConfirmDialog`. Shows a spinner
 * while pending and toasts the outcome.
 */
export function ActionButton({
  run,
  children,
  successTitle,
  successDescription,
  errorTitle = 'That did not go through',
  onDone,
  variant,
  size,
  className,
  disabled,
}: ActionButtonProps) {
  const [pending, startTransition] = React.useTransition();

  const handleClick = () => {
    startTransition(async () => {
      const result = await run();
      if (!result.ok) {
        toast.error(errorTitle, { description: result.error });
        return;
      }
      if (successTitle) toast.success(successTitle, { description: successDescription });
      onDone?.();
    });
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={handleClick}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={className}
    >
      {pending && <Spinner />}
      {children}
    </Button>
  );
}
