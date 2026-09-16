'use client';

import * as React from 'react';
import { LandmarkIcon, ShieldAlertIcon } from 'lucide-react';
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { PrimaryAction } from '@/components/oso/primary-action';
import { Skeleton } from '@/components/ui/skeleton';
import { SupportChannels } from '@/components/oso/support-channels';
import { toast } from '@/components/oso/toast';
import {
  dedupeBanksByCode,
  isValidNigerianAccountNumber,
  type BankOption,
} from '@/lib/providers/paystack';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';
import { getBankList, resolveBankAccount } from '../_lib/actions';
import { NativeSelect } from './native-select';

type LoadState = 'loading' | 'ready' | 'not_configured' | 'error';

/**
 * Add + verify a bank account in one step, through `bank-resolve`
 * (`apps/vendor-pwa/.../payouts/_components/add-bank-dialog.tsx` solved this
 * first — this is that dialog rebuilt on our own drawer and NativeSelect,
 * with the dedupe-by-code fix folded into `@/lib/providers/paystack`).
 *
 * A bespoke drawer rather than `<ConfirmDrawer>`: this form needs a real
 * disabled-until-valid submit button while the bank list loads and the fields
 * fill in, which `<ConfirmDrawer>` does not model — it validates once, on
 * confirm.
 */
export function AddBankDrawer({
  hasDefault,
  support,
}: {
  hasDefault: boolean;
  /** Errand support's channels, from the `support.*` settings; a null channel is not drawn. */
  support: SupportLinks;
}) {
  const [open, setOpen] = React.useState(false);
  const [loadState, setLoadState] = React.useState<LoadState>('loading');
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [banks, setBanks] = React.useState<BankOption[]>([]);
  const [bankCode, setBankCode] = React.useState('');
  const [accountNumber, setAccountNumber] = React.useState('');
  const [makeDefault, setMakeDefault] = React.useState(!hasDefault);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadState('loading');
    setLoadError(null);
    void getBankList().then((r) => {
      if (cancelled) return;
      if (!r.ok) {
        setLoadState('error');
        setLoadError(r.error);
        return;
      }
      if (!r.data.configured) {
        setLoadState('not_configured');
        return;
      }
      setBanks(r.data.banks);
      setLoadState('ready');
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const canSubmit =
    loadState === 'ready' &&
    bankCode !== '' &&
    isValidNigerianAccountNumber(accountNumber) &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setFormError(null);
    const r = await resolveBankAccount({
      bank_code: bankCode,
      account_number: accountNumber,
      make_default: makeDefault,
    });
    setSubmitting(false);
    if (!r.ok) {
      setFormError(r.error);
      toast.error('Could not add that account', { description: r.error });
      return;
    }
    toast.success('Bank account added', {
      description: r.data.account_name ? `${r.data.account_name} — verified.` : 'Verified.',
    });
    setOpen(false);
    setBankCode('');
    setAccountNumber('');
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!submitting) setOpen(next);
      }}
    >
      <DrawerTrigger asChild>
        <Button size="lg">
          <LandmarkIcon /> Add bank account
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <span
            aria-hidden
            className="rounded-control bg-panel-2 text-ink-2 mb-1 grid size-11 place-items-center [&>svg]:size-[22px]"
          >
            <LandmarkIcon strokeWidth={2} />
          </span>
          <DrawerTitle>Add a bank account</DrawerTitle>
          <DrawerDescription>
            We verify the account name with your bank before saving it.
          </DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="flex flex-col gap-4">
          {loadState === 'loading' && (
            <div className="flex flex-col gap-3 py-1" aria-busy aria-label="Loading banks">
              <Skeleton className="h-[52px] w-full" />
              <Skeleton className="h-[52px] w-full" />
            </div>
          )}

          {loadState === 'error' && (
            <FieldError>{loadError ?? 'Could not load the bank list.'}</FieldError>
          )}

          {loadState === 'not_configured' && (
            <div
              role="status"
              className="rounded-control bg-stop-wash text-stop-ink flex items-start gap-3 p-4"
            >
              <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="text-[13.5px] leading-relaxed">
                <p className="font-semibold">Bank verification isn&apos;t set up yet</p>
                <p className="mt-1 opacity-90">
                  Errand hasn&apos;t connected a payments provider on this project, so new accounts
                  can&apos;t be verified automatically right now.{' '}
                  {hasSupportLinks(support) ? (
                    <>
                      <SupportChannels support={support} linkClassName="font-semibold underline" />{' '}
                      with your bank name, account number and the name on the account, and Errand
                      support will add it for you in the meantime.
                    </>
                  ) : (
                    'Errand support can add it for you in the meantime.'
                  )}
                </p>
              </div>
            </div>
          )}

          {loadState === 'ready' && (
            <form
              id="add-bank-form"
              onSubmit={handleSubmit}
              className="flex flex-col gap-4"
              noValidate
            >
              <Field>
                <Label htmlFor="bank-select">Bank</Label>
                <NativeSelect
                  id="bank-select"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                >
                  <option value="" disabled>
                    Pick a bank
                  </option>
                  {dedupeBanksByCode(banks).map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>

              <Field>
                <Label htmlFor="account-number">Account number</Label>
                <Input
                  id="account-number"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="0123456789"
                />
                <FieldHint>10 digits, no spaces.</FieldHint>
              </Field>

              <label className="rounded-control bg-panel-2 flex min-h-12 items-center justify-between gap-4 px-4 py-3">
                <span className="text-ink text-[15px] font-medium">
                  Make this my default account
                </span>
                <input
                  type="checkbox"
                  checked={makeDefault}
                  onChange={(e) => setMakeDefault(e.target.checked)}
                  className="accent-signal size-5"
                />
              </label>

              {formError && <FieldError>{formError}</FieldError>}
            </form>
          )}
        </DrawerBody>

        <DrawerFooter>
          {loadState === 'ready' && (
            <PrimaryAction
              type="submit"
              form="add-bank-form"
              disabled={!canSubmit}
              pending={submitting}
              pendingLabel="Verifying…"
            >
              Verify and add
            </PrimaryAction>
          )}
          <DrawerClose asChild>
            <Button variant="ghost" size="lg" block disabled={submitting}>
              Close
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
