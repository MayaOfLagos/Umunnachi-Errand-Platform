import type { Config } from 'tailwindcss';
import preset from '@errand/config/tailwind';

const config: Config = {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // The two faces `next/font` exposes from app/layout.tsx. Sora (display)
      // + Manrope (body) keep the public site in the product's voice.
      fontFamily: {
        display: ['var(--font-display)', 'Segoe UI', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      // The type scale from docs/customer-build/01-DESIGN.md. Use these, not
      // `text-[13px]`: a size that exists in one place can be changed in one place.
      // Every name here must also be registered in packages/ui `cn()`'s
      // extendTailwindMerge list, or `cn()` reads it as a colour and eats it.
      fontSize: {
        // Hero scale for the marketing jumbotron. Used as raw class strings
        // (never through cn()), so the tailwind-merge named-size trap does not apply.
        'display-2xl': ['36px', { lineHeight: '42px', letterSpacing: '-0.015em' }],
        'display-2xl-lg': ['54px', { lineHeight: '60px', letterSpacing: '-0.015em' }],
        'display-xl': ['28px', { lineHeight: '34px', letterSpacing: '-0.01em' }],
        'display-xl-lg': ['34px', { lineHeight: '40px', letterSpacing: '-0.01em' }],
        'display-lg': ['22px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
        'display-lg-lg': ['26px', { lineHeight: '32px', letterSpacing: '-0.01em' }],
        'display-md': ['17px', { lineHeight: '22px' }],
        'display-sm': ['14.5px', { lineHeight: '18px' }],
        body: ['15px', { lineHeight: '22px' }],
        'body-lg': ['17px', { lineHeight: '26px' }],
        'body-sm': ['13px', { lineHeight: '18px' }],
        caption: ['11.5px', { lineHeight: '16px', letterSpacing: '0.02em' }],
        nav: ['10.5px', { lineHeight: '14px' }],
      },
      colors: {
        cream: {
          DEFAULT: '#FDFCF7',
          50: '#FEFDFA',
          100: '#FBF9F1',
          200: '#F5F0E1',
        },
        ink: {
          DEFAULT: '#1A1D26',
          soft: '#2B2F3A',
          muted: '#6B7280',
          faint: '#9CA3AF',
        },
        orange: {
          50: '#FFF6EC',
          100: '#FFE8CC',
          200: '#FFCC8F',
          400: '#FF9A3D',
          500: '#FF7A00',
          600: '#E56A00',
          700: '#B65200',
        },
        emerald: {
          50: '#E8F5EE',
          100: '#C7E7D3',
          500: '#0E7A48',
          600: '#0A5C36',
          700: '#084A2B',
        },
        diaspora: {
          from: '#6D28D9',
          via: '#4F46E5',
          to: '#0891B2',
        },
      },
      borderRadius: {
        xl2: '20px',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.04)',
        pop: '0 6px 20px -6px rgba(16, 24, 40, 0.15), 0 2px 6px rgba(16, 24, 40, 0.05)',
        float: '0 12px 32px -12px rgba(16, 24, 40, 0.22), 0 4px 10px rgba(16, 24, 40, 0.06)',
        glow: '0 8px 30px -6px rgba(255, 122, 0, 0.35)',
        card: '0 1px 2px rgba(16, 24, 40, 0.05), 0 12px 32px -16px rgba(16, 24, 40, 0.18)',
      },
    },
  },
};

export default config;
