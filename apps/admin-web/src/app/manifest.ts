import type { MetadataRoute } from 'next';

// Hex equivalents of the Neutral tokens in globals.css: --background oklch(1 0 0),
// --primary oklch(0.205 0 0) (neutral-900).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Errand Admin',
    short_name: 'Errand Admin',
    description: 'Ops console for the Umunnachi Errand Platform',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#171717',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
