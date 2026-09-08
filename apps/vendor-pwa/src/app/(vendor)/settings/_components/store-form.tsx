'use client';

import * as React from 'react';
import { LocateFixedIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { MoneyInput } from '@/components/ahia/fields';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { updateStore } from '@/app/(vendor)/settings/_lib/actions';
import { decodeEwkbPoint } from '@/app/(vendor)/settings/_lib/geo';

const CONTROL = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

const CATEGORIES = [
  { value: 'food', label: 'Food' },
  { value: 'groceries', label: 'Groceries' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'other', label: 'Other' },
] as const;

export interface StoreFormInitial {
  name: string;
  tagline: string;
  category: string;
  marketId: string;
  villageId: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  opensAt: string;
  closesAt: string;
  minOrderKobo: number;
}

function toTimeInput(v: string): string {
  return v ? v.slice(0, 5) : '';
}

export function StoreForm({
  initial,
  markets,
  villages,
  lastChanged,
}: {
  initial: StoreFormInitial;
  markets: { id: string; name: string; location: string | null }[];
  villages: { id: string; name: string }[];
  lastChanged: string | null;
}) {
  const [name, setName] = React.useState(initial.name);
  const [tagline, setTagline] = React.useState(initial.tagline);
  const [category, setCategory] = React.useState(initial.category);
  const [marketId, setMarketId] = React.useState(initial.marketId);
  const [villageId, setVillageId] = React.useState(initial.villageId);
  const [lat, setLat] = React.useState<number | null>(initial.lat);
  const [lng, setLng] = React.useState<number | null>(initial.lng);
  const [phone, setPhone] = React.useState(initial.phone);
  const [opensAt, setOpensAt] = React.useState(toTimeInput(initial.opensAt));
  const [closesAt, setClosesAt] = React.useState(toTimeInput(initial.closesAt));
  const [minOrderKobo, setMinOrderKobo] = React.useState<number | null>(initial.minOrderKobo);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedMarket = markets.find((m) => m.id === marketId);

  const useMarketLocation = () => {
    if (!selectedMarket) return;
    const point = decodeEwkbPoint(selectedMarket.location);
    if (!point) {
      toast.error("Could not read that market's location");
      return;
    }
    setLat(point.lat);
    setLng(point.lng);
    toast.success(`Set to ${selectedMarket.name}`);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await updateStore({
      name,
      tagline: tagline.trim() || null,
      category: category as 'food' | 'groceries' | 'pharmacy' | 'other',
      marketId: marketId || null,
      villageId: villageId || null,
      lat,
      lng,
      phone: phone.trim() || null,
      opensAt: opensAt || null,
      closesAt: closesAt || null,
      minOrderKobo: minOrderKobo ?? 0,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      toast.error('Could not save', { description: res.error });
      return;
    }
    toast.success('Store details saved');
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Stall basics</CardTitle>
            <CardMeta>As customers see it on the marketplace</CardMeta>
          </div>
        </CardHeader>
        <Field>
          <FieldLabel htmlFor="store-name" className="text-[13.5px] font-medium">
            Stall name
          </FieldLabel>
          <Input
            id="store-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={CONTROL}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="store-tagline" className="text-[13.5px] font-medium">
            Tagline
          </FieldLabel>
          <Textarea
            id="store-tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="What makes your stall worth the trip"
            className="rounded-control bg-surface min-h-20 px-3.5 py-2.5 text-base md:text-sm"
          />
          <FieldDescription className="text-[12.5px]">Up to 120 characters</FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="store-category" className="text-[13.5px] font-medium">
              Category
            </FieldLabel>
            <NativeSelect
              id="store-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={`${CONTROL} w-full`}
            >
              {CATEGORIES.map((c) => (
                <NativeSelectOption key={c.value} value={c.value}>
                  {c.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="store-min-order" className="text-[13.5px] font-medium">
              Minimum order
            </FieldLabel>
            <MoneyInput id="store-min-order" value={minOrderKobo} onChange={setMinOrderKobo} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="store-market" className="text-[13.5px] font-medium">
              Market
            </FieldLabel>
            <NativeSelect
              id="store-market"
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
              className={`${CONTROL} w-full`}
            >
              <NativeSelectOption value="">No market</NativeSelectOption>
              {markets.map((m) => (
                <NativeSelectOption key={m.id} value={m.id}>
                  {m.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="store-village" className="text-[13.5px] font-medium">
              Village
            </FieldLabel>
            <NativeSelect
              id="store-village"
              value={villageId}
              onChange={(e) => setVillageId(e.target.value)}
              className={`${CONTROL} w-full`}
            >
              <NativeSelectOption value="">No village</NativeSelectOption>
              {villages.map((v) => (
                <NativeSelectOption key={v.id} value={v.id}>
                  {v.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="store-phone" className="text-[13.5px] font-medium">
            Phone
          </FieldLabel>
          <Input
            id="store-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+2348012345678"
            className={CONTROL}
          />
          <FieldDescription className="text-[12.5px]">Where the runner calls</FieldDescription>
        </Field>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Location</CardTitle>
            <CardMeta>So customers and runners can find you</CardMeta>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={useMarketLocation}
            disabled={!selectedMarket}
          >
            <LocateFixedIcon className="size-3.5" /> Use market location
          </Button>
        </CardHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="store-lat" className="text-[13.5px] font-medium">
              Latitude
            </FieldLabel>
            <Input
              id="store-lat"
              type="number"
              step="any"
              value={lat ?? ''}
              onChange={(e) => setLat(e.target.value === '' ? null : Number(e.target.value))}
              className={`${CONTROL} tabular-nums`}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="store-lng" className="text-[13.5px] font-medium">
              Longitude
            </FieldLabel>
            <Input
              id="store-lng"
              type="number"
              step="any"
              value={lng ?? ''}
              onChange={(e) => setLng(e.target.value === '' ? null : Number(e.target.value))}
              className={`${CONTROL} tabular-nums`}
            />
          </Field>
        </div>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Opening hours</CardTitle>
            <CardMeta>Shown on your stall page</CardMeta>
          </div>
        </CardHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="store-opens" className="text-[13.5px] font-medium">
              Opens
            </FieldLabel>
            <Input
              id="store-opens"
              type="time"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
              className={CONTROL}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="store-closes" className="text-[13.5px] font-medium">
              Closes
            </FieldLabel>
            <Input
              id="store-closes"
              type="time"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
              className={CONTROL}
            />
          </Field>
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-danger text-[13.5px]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-meta">
          {lastChanged ? `Last changed by you at ${lastChanged}` : 'No changes yet'}
        </p>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
