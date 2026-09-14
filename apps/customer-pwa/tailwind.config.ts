import type { Config } from 'tailwindcss';
import preset from '@errand/config/tailwind';

const config: Config = {
  presets: [preset],
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // The two faces `next/font` exposes from app/layout.tsx. The preset names
      // Poppins and Inter, which nothing ever loaded; these variables are what
      // actually resolve on a customer's phone.
      fontFamily: {
        display: ['var(--font-display)', 'Segoe UI', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      // The type scale from docs/customer-build/01-DESIGN.md. Use these, not
      // `text-[13px]`: a size that exists in one place can be changed in one place.
      fontSize: {
        'display-xl': ['28px', { lineHeight: '34px', letterSpacing: '-0.01em' }],
        'display-xl-lg': ['34px', { lineHeight: '40px', letterSpacing: '-0.01em' }],
        'display-lg': ['22px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
        'display-lg-lg': ['26px', { lineHeight: '32px', letterSpacing: '-0.01em' }],
        'display-md': ['17px', { lineHeight: '22px' }],
        'display-sm': ['14.5px', { lineHeight: '18px' }],
        body: ['15px', { lineHeight: '22px' }],
        'body-sm': ['13px', { lineHeight: '18px' }],
        caption: ['11.5px', { lineHeight: '16px', letterSpacing: '0.02em' }],
        nav: ['10.5px', { lineHeight: '14px' }],
      },
      colors: {
        // Customer-app palette. Warmer + more layered than the base preset.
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
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' },
        },
        'slide-down': {
          '0%': { transform: 'translateY(0)' },
          '100%': { transform: 'translateY(100%)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
      },
      animation: {
        'fade-in': 'fade-in 200ms ease-out',
        'slide-up': 'slide-up 260ms cubic-bezier(0.32, 0.72, 0, 1)',
        'slide-down': 'slide-down 240ms cubic-bezier(0.32, 0.72, 0, 1)',
        'scale-in': 'scale-in 180ms cubic-bezier(0.32, 0.72, 0, 1)',
        shimmer: 'shimmer 1.6s infinite',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
        rise: 'rise 280ms ease-out both',
      },
    },
  },
};

export default config;
