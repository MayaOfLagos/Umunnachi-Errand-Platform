// Load .env.local from the monorepo root so all apps share one env file.
const path = require('path');
// forceReload=true is REQUIRED: @next/env memoizes per process, and Next has
// already called loadEnvConfig(appDir) before next.config.js runs — that first
// call finds nothing in apps/<app>/ and caches the empty result. Without
// forceReload our root-dir call is a no-op.
const isDev = process.env.NODE_ENV !== 'production';
require('@next/env').loadEnvConfig(path.resolve(__dirname, '../..'), isDev, console, true);

// Next inlines NEXT_PUBLIC_* into the client bundle from its own env scan,
// which runs BEFORE next.config.js — so loadEnvConfig above is too late for
// client components. Forward every NEXT_PUBLIC_* explicitly via `env`.
const publicEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k.startsWith('NEXT_PUBLIC_')),
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['*.ngrok-free.app', '*.ngrok.app', '*.ngrok-free.dev', '*.ngrok.io'],
  // The dev overlay's badge sits bottom-left, exactly on top of the Today tab,
  // which makes every footer-nav screenshot in this build unreviewable.
  devIndicators: false,
  // A rider pays for every kilobyte on 3G (01-DESIGN.md §12). Both of these are
  // barrel packages: `import { Slot } from 'radix-ui'` and
  // `import { ZapIcon } from 'lucide-react'` each pull their whole index into
  // the graph unless Next rewrites them to deep imports. Measured on this app:
  // /unauthorized went from 54.3 kB to 802 B with these two lines.
  experimental: {
    optimizePackageImports: ['lucide-react', 'radix-ui'],
  },
  env: publicEnv,
  transpilePackages: ['@errand/ui', '@errand/api-client', '@errand/db-types', '@errand/i18n'],
  typedRoutes: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
    ],
  },
};

module.exports = nextConfig;
