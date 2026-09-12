'use client';

/**
 * "Deliver to" at checkout, and the drawer behind it.
 *
 * A drawer, never a centred dialog and never a browser dialog. On a phone this
 * is a bottom sheet the thumb can reach; `window.confirm` would block the page,
 * cannot be styled, and reads like the site has been hijacked.
 *
 * The picker owns the selection and tells the page about it through
 * `onSelect`, so the rest of checkout — the payment section, the place-order
 * button — neither knows nor cares how an address was chosen. It just receives
 * the address id that `place_order` will be given as `dropoff.address_id`.
 */

import { useEffect, useState } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { AddressForm, type AddressFormValue } from '@/components/address/address-form';
import { toast } from '@/components/ui/toast';
import { addressSubtitle, type SavedAddress } from '@/lib/addresses';
import { useAddresses } from '@/lib/use-addresses';
import { addAddress } from '@/app/(customer)/_lib/address-actions';
import { cn } from '@/lib/cn';

interface AddressPickerProps {
  /** The address the page has chosen, or null to fall back to the default. */
  selectedId: string | null;
  /**
   * Called with the address the order should be delivered to — including on
   * first load, so the page has a `dropoff.address_id` for `place_order`
   * without having to know how the default was picked.
   */
  onSelect: (address: SavedAddress | null) => void;
}

export function AddressPicker({ selectedId, onSelect }: AddressPickerProps) {
  const { addresses, villages, loading, setAddresses } = useAddresses();
  const [list, setList] = useState<SavedAddress[]>([]);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => setList(addresses), [addresses]);

  const selected = list.find((a) => a.id === selectedId) ?? list.find((a) => a.is_default) ?? null;

  // Tell the page which address it has, once the list is in. A checkout that
  // renders a default address but hands `place_order` a null id is the kind of
  // bug that only shows up on the Place order button.
  useEffect(() => {
    if (!loading) onSelect(selected ?? null);
    // `selected?.id` rather than `selected`: a fresh object every render loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, selected?.id]);

  async function handleAdd(value: AddressFormValue) {
    const result = await addAddress({
      label: value.label,
      line1: value.line1,
      line2: value.line2 || undefined,
      lng: value.lng,
      lat: value.lat,
      isDefault: value.isDefault,
    });
    if (!result.ok) return result;

    const saved = result.data;
    const next = [saved, ...list.map((a) => (saved.is_default ? { ...a, is_default: false } : a))];
    setList(next);
    setAddresses(next);
    onSelect(saved);
    setAdding(false);
    setOpen(false);
    toast.success('Address saved', { description: saved.label });
    return { ok: true as const };
  }

  if (loading) {
    return (
      <section className="animate-pulse rounded-xl2 bg-white p-5 shadow-soft">
        <div className="mb-3 h-3 w-24 rounded bg-ink/5" />
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 shrink-0 rounded-xl bg-orange-50" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-24 rounded bg-ink/10" />
            <div className="h-3 w-44 rounded bg-ink/5" />
            <div className="h-3 w-32 rounded bg-ink/5" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="rounded-xl2 bg-white p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
            Deliver to
          </h2>
          <button
            type="button"
            onClick={() => {
              setAdding(list.length === 0);
              setOpen(true);
            }}
            className="text-sm font-semibold text-orange-500 transition hover:text-orange-600"
          >
            {list.length === 0 ? 'Add address' : 'Change'}
          </button>
        </div>

        {selected ? (
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-500">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-ink">{selected.label}</p>
              <p className="text-sm text-ink-muted">{selected.line1}</p>
              {addressSubtitle(selected) && (
                <p className="text-xs text-ink-muted">{addressSubtitle(selected)}</p>
              )}
            </div>
          </div>
        ) : (
          // The empty state is the normal one for a new customer, not an error.
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setOpen(true);
            }}
            className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-ink/15 p-4 text-left transition hover:border-orange-500 hover:bg-orange-50/30"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-cream-100 text-ink-muted">
              <Plus className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-base font-bold text-ink">
                Where should the rider bring it?
              </span>
              <span className="block text-xs text-ink-muted">
                Add your first delivery address
              </span>
            </span>
          </button>
        )}
      </section>

      <Drawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAdding(false);
        }}
        title={adding ? 'Add an address' : 'Choose delivery address'}
        description={
          adding
            ? 'A landmark and a point on the map — not a street number'
            : 'Where the rider should drop off'
        }
        fullHeight={adding}
      >
        {adding ? (
          <AddressForm
            villages={villages}
            forceDefault={list.length === 0}
            submitLabel="Save address"
            onSubmit={handleAdd}
            onCancel={() => (list.length === 0 ? setOpen(false) : setAdding(false))}
          />
        ) : (
          <div className="space-y-2">
            {list.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onSelect(a);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left transition',
                  selected?.id === a.id
                    ? 'border-orange-500 bg-orange-50/50'
                    : 'border-ink/5 hover:bg-cream-100',
                )}
              >
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-orange-50 text-orange-500">
                  <MapPin className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-ink">{a.label}</span>
                    {a.is_default && (
                      <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                        Default
                      </span>
                    )}
                  </span>
                  <span className="block text-sm text-ink-muted">{a.line1}</span>
                  {addressSubtitle(a) && (
                    <span className="block text-xs text-ink-muted">{addressSubtitle(a)}</span>
                  )}
                </span>
                {selected?.id === a.id && (
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" />
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex w-full items-center gap-2 rounded-xl border-2 border-dashed border-ink/15 p-4 text-sm font-semibold text-orange-500 transition hover:border-orange-500 hover:bg-orange-50/30"
            >
              <Plus className="h-4 w-4" /> Add new address
            </button>
          </div>
        )}
      </Drawer>
    </>
  );
}
