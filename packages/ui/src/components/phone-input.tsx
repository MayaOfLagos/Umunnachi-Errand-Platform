'use client';

import { useMemo, type ChangeEvent } from 'react';
import { cn } from '../cn';

export interface Country {
  code: string; // ISO like 'NG'
  dial: string; // '+234'
  flag: string; // emoji
  label: string;
}

export const DEFAULT_COUNTRIES: Country[] = [
  { code: 'NG', dial: '+234', flag: '🇳🇬', label: 'Nigeria' },
  { code: 'GB', dial: '+44', flag: '🇬🇧', label: 'United Kingdom' },
  { code: 'US', dial: '+1', flag: '🇺🇸', label: 'United States' },
  { code: 'CA', dial: '+1', flag: '🇨🇦', label: 'Canada' },
  { code: 'AU', dial: '+61', flag: '🇦🇺', label: 'Australia' },
  { code: 'IE', dial: '+353', flag: '🇮🇪', label: 'Ireland' },
];

interface PhoneInputProps {
  /** E.164 phone number, e.g. "+2348012345678". Empty string means no digits yet. */
  value: string;
  onChange: (e164: string) => void;
  countries?: Country[];
  /** ISO country code to default to. */
  defaultCountry?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Parses an E.164 value into { dial, national }. If the value doesn't match any
 * known dial code, falls back to the default country + treats the whole value as
 * the national part.
 */
function splitE164(value: string, countries: Country[], defaultDial: string) {
  const match = countries
    .slice()
    .sort((a, b) => b.dial.length - a.dial.length)
    .find((c) => value.startsWith(c.dial));
  if (match) return { dial: match.dial, national: value.slice(match.dial.length) };
  return { dial: defaultDial, national: value.startsWith('+') ? '' : value };
}

export function PhoneInput({
  value,
  onChange,
  countries = DEFAULT_COUNTRIES,
  defaultCountry = 'NG',
  placeholder = '801 234 5678',
  disabled,
  className,
}: PhoneInputProps) {
  const defaultDial = useMemo(
    () => countries.find((c) => c.code === defaultCountry)?.dial ?? '+234',
    [countries, defaultCountry],
  );

  const { dial, national } = useMemo(
    () => splitE164(value, countries, defaultDial),
    [value, countries, defaultDial],
  );

  function handleDialChange(e: ChangeEvent<HTMLSelectElement>) {
    onChange(`${e.target.value}${national}`);
  }

  function handleNationalChange(e: ChangeEvent<HTMLInputElement>) {
    const digits = e.target.value.replace(/\D/g, '');
    onChange(`${dial}${digits}`);
  }

  return (
    <div
      className={cn(
        'flex items-stretch overflow-hidden rounded-xl border-2 border-gray-200 bg-white',
        'focus-within:border-brand-orange',
        disabled && 'opacity-50',
        className,
      )}
    >
      <select
        value={dial}
        onChange={handleDialChange}
        disabled={disabled}
        aria-label="Country code"
        className="border-r-2 border-gray-200 bg-gray-100 px-3 text-sm font-semibold text-gray-700 focus:outline-none"
      >
        {countries.map((c) => (
          <option key={`${c.code}-${c.dial}`} value={c.dial}>
            {c.flag} {c.dial}
          </option>
        ))}
      </select>
      <input
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        value={national}
        onChange={handleNationalChange}
        placeholder={placeholder}
        disabled={disabled}
        className="min-h-tap flex-1 bg-transparent px-4 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none"
      />
    </div>
  );
}
