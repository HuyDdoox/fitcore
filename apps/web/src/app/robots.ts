import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') || 'https://fitcore-huydo2.vercel.app';
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin/', '/member/', '/trainer/', '/pay-sandbox/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
