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
import { IconTile } from '@/components/ui/icon-tile';
import { Skeleton } from '@/components/ui/skeleton';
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
  /**
   * A page may ask for the drawer itself. Checkout does: its Pay button reads
   * "Add a delivery address" until there is one, and a button that names an
   * action has to perform it rather than sit there disabled. The drawer stays
   * this component's own state; this is a request, cleared once answered.
   */
  openRequest?: boolean;
  onOpenRequestHandled?: () => void;
}

export function AddressPicker({
  selectedId,
  onSelect,
  openRequest,
  onOpenRequestHandled,
}: AddressPickerProps) {
  const { addresses, villages, loading, setAddresses } = useAddresses();
  const [list, setList] = useState<SavedAddress[]>([]);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => setList(addresses), [addresses]);

  useEffect(() => {
    if (!openRequest || loading) return;
    setAdding(addresses.length === 0);
    setOpen(true);
    onOpenRequestHandled?.();
  }, [openRequest, loading, addresses.length, onOpenRequestHandled]);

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
      <section aria-busy="true">
        <Skeleton className="mb-3 h-5 w-28" />
        <div className="border-ink/5 flex items-start gap-3 rounded-2xl border bg-white p-4">
          <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-44" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      {/* A heading and its content, not a card. The card is the one thing you
          can tap — the address itself, and the drawer behind it. */}
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="font-display text-display-md text-ink font-bold">Deliver to</h2>
          <button
            type="button"
            onClick={() => {
              setAdding(list.length === 0);
              setOpen(true);
            }}
            className="text-body-sm shrink-0 font-semibold text-orange-600 transition hover:text-orange-700"
          >
            {list.length === 0 ? 'Add address' : 'Change'}
          </button>
        </div>

        {selected ? (
          <div className="border-ink/5 flex items-start gap-3 rounded-2xl border bg-white p-4">
            <IconTile icon={MapPin} size="md" tint="bg-cream-100" iconClass="text-ink-muted" />
            <div className="min-w-0">
              <p className="font-display text-display-sm text-ink font-bold">{selected.label}</p>
              <p className="text-body-sm text-ink-muted">{selected.line1}</p>
              {addressSubtitle(selected) && (
                <p className="text-caption text-ink-faint">{addressSubtitle(selected)}</p>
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
            className="border-ink/15 flex w-full items-center gap-3 rounded-2xl border border-dashed p-4 text-left transition hover:border-orange-500 hover:bg-orange-50/30"
          >
            <IconTile icon={Plus} size="md" tint="bg-cream-100" iconClass="text-ink-muted" />
            <span className="min-w-0">
              <span className="font-display text-display-sm text-ink block font-bold">
                Where should the rider bring it?
              </span>
              <span className="text-body-sm text-ink-muted block">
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
                  'flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition',
                  selected?.id === a.id
                    ? 'border-orange-500 bg-orange-50/60 ring-1 ring-orange-500'
                    : 'border-ink/5 hover:bg-cream-100',
                )}
              >
                <IconTile
                  icon={MapPin}
                  size="sm"
                  tint={selected?.id === a.id ? 'bg-white' : 'bg-cream-100'}
                  iconClass={selected?.id === a.id ? 'text-orange-600' : 'text-ink-muted'}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-display text-display-sm text-ink font-bold">
                      {a.label}
                    </span>
                    {a.is_default && (
                      <span className="bg-ink/5 text-caption text-ink-muted rounded-full px-2 py-0.5 font-bold uppercase tracking-wide">
                        Default
                      </span>
                    )}
                  </span>
                  <span className="text-body-sm text-ink-muted block">{a.line1}</span>
                  {addressSubtitle(a) && (
                    <span className="text-caption text-ink-faint block">{addressSubtitle(a)}</span>
                  )}
                </span>
                {selected?.id === a.id && (
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="border-ink/15 text-body-sm flex w-full items-center gap-2 rounded-2xl border border-dashed p-4 font-semibold text-orange-600 transition hover:border-orange-500 hover:bg-orange-50/30"
            >
              <Plus className="h-4 w-4" /> Add new address
            </button>
          </div>
        )}
      </Drawer>
    </>
  );
}
