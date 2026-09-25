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
  experimental: {
    // `radix-ui` and `lucide-react` are barrel packages: one named import pulls
    // the whole index into that route's graph unless Next is told to rewrite it
    // into a deep import at build time. Measured on the runner app at ~53 kB a
    // route before this line existed.
    optimizePackageImports: ['lucide-react', 'radix-ui'],
  },
  env: publicEnv,
  // Lets a second instance (verification, CI preview) run alongside `pnpm dev`
  // without fighting over .next/trace on Windows. Default is unchanged.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  transpilePackages: ['@errand/ui', '@errand/api-client', '@errand/db-types', '@errand/i18n'],
  typedRoutes: true,
};

module.exports = nextConfig;
