'use client';

import * as React from 'react';
import { LandmarkIcon, ShieldAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/ahia/responsive-dialog';
import { SupportChannels } from '@/components/ahia/support-channels';
import { toast } from '@/components/ahia/toast';
import { isValidNigerianAccountNumber, type BankOption } from '@/lib/providers/paystack';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';
import { getBankList, resolveBankAccount } from '../_lib/actions';

const INPUT = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

type LoadState = 'loading' | 'ready' | 'not_configured' | 'error';

/**
 * A handful of Paystack's bank codes are shared by two listings (some microfinance
 * banks migrated codes, e.g. `50572` = both "BANKIT MFB" and "BANKIT MICROFINANCE
 * BANK LTD ") — same value either way when resolving an account, so keep the first
 * and drop the duplicate rather than rendering two identical-value `<option>`s.
 */
function dedupeByCode(banks: BankOption[]): BankOption[] {
  const seen = new Set<string>();
  return banks.filter((b) => (seen.has(b.code) ? false : (seen.add(b.code), true)));
}

export function AddBankDialog({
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
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>
        <Button size="sm">
          <LandmarkIcon /> Add bank account
        </Button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Add a bank account</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            We verify the account name with your bank before saving it.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          {loadState === 'loading' && (
            <div className="flex items-center justify-center py-10">
              <Spinner className="size-6" />
            </div>
          )}
          {loadState === 'error' && (
            <p role="alert" className="text-danger-ink text-sm">
              {loadError ?? 'Could not load the bank list.'}
            </p>
          )}
          {loadState === 'not_configured' && (
            <div
              role="status"
              className="rounded-control bg-warn-soft text-warn-ink flex items-start gap-3 p-4"
            >
              <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="text-[13.5px]">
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
                <FieldLabel htmlFor="bank-select">Bank</FieldLabel>
                <NativeSelect
                  id="bank-select"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className={`${INPUT} w-full`}
                >
                  <NativeSelectOption value="" disabled>
                    Pick a bank
                  </NativeSelectOption>
                  {dedupeByCode(banks).map((b) => (
                    <NativeSelectOption key={b.code} value={b.code}>
                      {b.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="account-number">Account number</FieldLabel>
                <Input
                  id="account-number"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="0123456789"
                  className={INPUT}
                />
                <FieldDescription>10 digits, no spaces.</FieldDescription>
              </Field>
              <Field
                orientation="horizontal"
                className="rounded-control bg-surface-2 items-center justify-between gap-4 px-4 py-3"
              >
                <FieldLabel htmlFor="make-default" className="text-[14px] font-medium">
                  Make this my default account
                </FieldLabel>
                <Switch id="make-default" checked={makeDefault} onCheckedChange={setMakeDefault} />
              </Field>
              {formError && (
                <p role="alert" className="text-danger-ink text-sm">
                  {formError}
                </p>
              )}
            </form>
          )}
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline">Close</Button>
          </ResponsiveDialogClose>
          {loadState === 'ready' && (
            <Button type="submit" form="add-bank-form" disabled={!canSubmit}>
              {submitting && <Spinner />}
              Verify and add
            </Button>
          )}
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
