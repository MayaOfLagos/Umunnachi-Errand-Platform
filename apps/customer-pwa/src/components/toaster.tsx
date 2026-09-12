'use client';

import { Toaster as HotToaster } from 'react-hot-toast';

/**
 * Mounted once in the customer shell. `react-hot-toast`, as the brief requires
 * for the customer and runner apps — never sonner, which is admin-only.
 *
 * Bottom-centre and lifted clear of the bottom nav: the customer's thumb and
 * eye are already down there, and a toast that lands behind the nav is a toast
 * nobody reads. The 96px allows for the nav plus the home indicator on an
 * iPhone; on desktop the nav is gone and the same offset simply reads as a
 * comfortable margin.
 */
export function Toaster() {
  return (
    <HotToaster
      position="bottom-center"
      gutter={8}
      containerStyle={{
        bottom: 'calc(96px + env(safe-area-inset-bottom, 0px))',
        left: 12,
        right: 12,
      }}
      toastOptions={{
        duration: 4500,
        style: {
          background: '#1A1D26',
          color: '#fff',
          borderRadius: 14,
          fontSize: 14,
          fontWeight: 500,
          padding: '12px 16px',
          maxWidth: 420,
        },
        success: { iconTheme: { primary: '#0E7A48', secondary: '#fff' } },
        error: { iconTheme: { primary: '#FF7A00', secondary: '#fff' } },
      }}
    />
  );
}
