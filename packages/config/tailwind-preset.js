/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          orange: '#FF7A00',
          'orange-light': '#FF9A3D',
          green: '#0A5C36',
          'green-light': '#0E7A48',
        },
        gray: {
          900: '#1C1C1E',
          700: '#3A3A3C',
          500: '#8E8E93',
          200: '#E5E5EA',
          100: '#F2F2F7',
        },
        bg: '#FAFAFA',
      },
      fontFamily: {
        display: ['Poppins', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '16px',
      },
      minHeight: {
        tap: '48px',
      },
      minWidth: {
        tap: '48px',
      },
      boxShadow: {
        card: '0 2px 8px rgba(0,0,0,0.04)',
        cta: '0 4px 12px rgba(255, 122, 0, 0.25)',
        'cta-hover': '0 6px 16px rgba(255, 122, 0, 0.35)',
      },
    },
  },
  plugins: [],
};
