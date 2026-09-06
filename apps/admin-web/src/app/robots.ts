import type { MetadataRoute } from 'next';

// Internal console: never indexed.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
