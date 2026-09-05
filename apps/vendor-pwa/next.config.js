// Load .env.local from the monorepo root so all apps share one env file.
const path = require('path');
require('@next/env').loadEnvConfig(path.resolve(__dirname, '../..'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
