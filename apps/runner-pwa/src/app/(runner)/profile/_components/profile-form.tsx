'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import Link from 'next/link';
import { LockIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/oso/surface';
import { toast } from '@/components/oso/toast';
import { formatPhone } from '@/lib/format';
import { updateProfile } from '@/app/(runner)/profile/_lib/actions';

const VEHICLE_OPTIONS: { value: 'motorcycle' | 'bicycle' | 'car' | 'foot'; label: string }[] = [
  { value: 'motorcycle', label: 'Motorcycle' },
  { value: 'bicycle', label: 'Bicycle' },
  { value: 'car', label: 'Car' },
  { value: 'foot', label: 'On foot' },
];

/** Two letters from a name, for the avatar circle. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function ProfileForm({
  initialName,
  phone,
  initialVehicleType,
  initialPlateNumber,
}: {
  initialName: string;
  phone: string | null;
  initialVehicleType: 'motorcycle' | 'bicycle' | 'car' | 'foot';
  initialPlateNumber: string;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(initialName);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [savingName, setSavingName] = React.useState(false);

  const [vehicleType, setVehicleType] = React.useState(initialVehicleType);
  const [plateNumber, setPlateNumber] = React.useState(initialPlateNumber);
  const [vehicleError, setVehicleError] = React.useState<string | null>(null);
  const [savingVehicle, setSavingVehicle] = React.useState(false);

  const onSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    if (name.trim() === initialName) {
      toast.info('Nothing changed');
      return;
    }
    setSavingName(true);
    const res = await updateProfile({ displayName: name });
    setSavingName(false);
    if (!res.ok) {
      setNameError(res.error);
      toast.error('Could not save your name', { description: res.error });
      return;
    }
    toast.success('Name updated');
    router.refresh();
  };

  const onSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setVehicleError(null);
    const trimmedPlate = plateNumber.trim();
    if (vehicleType === initialVehicleType && trimmedPlate === initialPlateNumber.trim()) {
      toast.info('Nothing changed');
      return;
    }
    setSavingVehicle(true);
    const res = await updateProfile({
      vehicleType,
      plateNumber: trimmedPlate || null,
    });
    setSavingVehicle(false);
    if (!res.ok) {
      setVehicleError(res.error);
      toast.error('Could not save your vehicle', { description: res.error });
      return;
    }
    toast.success('Vehicle updated');
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <span className="bg-panel-2 text-ink grid size-16 shrink-0 place-items-center rounded-full text-[20px] font-bold">
          {initials(name || 'Rider')}
        </span>
        <div className="min-w-0">
          <p className="text-ink text-[16px] font-semibold">{name || 'Rider'}</p>
          <p className="text-ink-2 text-[13px]">Rider on Errand</p>
        </div>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Your name</CardTitle>
            <CardMeta>Shown to Errand support and on your activity log</CardMeta>
          </div>
        </CardHeader>
        <form onSubmit={onSaveName} className="flex flex-col gap-3" noValidate>
          <Field data-invalid={nameError ? true : undefined}>
            <Label htmlFor="profile-name">Full name</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              disabled={savingName}
              aria-invalid={nameError ? true : undefined}
              required
              minLength={2}
              maxLength={60}
            />
            {nameError && <FieldError>{nameError}</FieldError>}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={savingName || name.trim().length < 2} size="lg">
              {savingName ? 'Saving…' : 'Save name'}
            </Button>
          </div>
        </form>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Phone number</CardTitle>
            <CardMeta>Your login identity — not editable here</CardMeta>
          </div>
        </CardHeader>
        <div className="bg-panel-2 rounded-control flex items-center gap-3 p-3.5">
          <span className="text-ink-2 grid size-10 shrink-0 place-items-center">
            <LockIcon className="size-[18px]" strokeWidth={2} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-ink text-[15px] font-semibold tabular-nums">{formatPhone(phone)}</p>
            <p className="text-ink-2 text-[12.5px]">
              To change your number,{' '}
              <Link href={'/security' as Route} className="text-ink underline underline-offset-4">
                go to Security
              </Link>
              .
            </p>
          </div>
        </div>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Vehicle</CardTitle>
            <CardMeta>What you ride, and its plate number</CardMeta>
          </div>
        </CardHeader>
        <form onSubmit={onSaveVehicle} className="flex flex-col gap-3" noValidate>
          <Field>
            <Label htmlFor="profile-vehicle">Vehicle type</Label>
            <select
              id="profile-vehicle"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as typeof vehicleType)}
              disabled={savingVehicle}
              className="border-edge bg-panel text-ink rounded-control focus-visible:border-signal disabled:bg-panel-2 h-[52px] w-full border px-3.5 text-[16px] outline-none disabled:opacity-60"
            >
              {VEHICLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field data-invalid={vehicleError ? true : undefined}>
            <Label htmlFor="profile-plate">Plate number</Label>
            <Input
              id="profile-plate"
              value={plateNumber}
              onChange={(e) => {
                setPlateNumber(e.target.value.toUpperCase());
                setVehicleError(null);
              }}
              disabled={savingVehicle || vehicleType === 'foot'}
              aria-invalid={vehicleError ? true : undefined}
              placeholder="ANM-234-KJ"
              maxLength={15}
              className="uppercase tabular-nums"
            />
            <FieldHint>
              {vehicleType === 'foot'
                ? 'No plate needed when you deliver on foot.'
                : 'Exactly as it appears on the plate.'}
            </FieldHint>
            {vehicleError && <FieldError>{vehicleError}</FieldError>}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={savingVehicle} size="lg">
              {savingVehicle ? 'Saving…' : 'Save vehicle'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
