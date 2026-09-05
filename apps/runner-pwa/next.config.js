// Load .env.local from the monorepo root so all apps share one env file.
const path = require('path');
require('@next/env').loadEnvConfig(path.resolve(__dirname, '../..'));

// Next inlines NEXT_PUBLIC_* into the client bundle from its own env scan,
// which runs BEFORE next.config.js — so loadEnvConfig above is too late for
// client components. Forward every NEXT_PUBLIC_* explicitly via `env`.
const publicEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k.startsWith('NEXT_PUBLIC_')),
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
