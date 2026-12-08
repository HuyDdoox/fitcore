import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') || 'https://fitcore-huydo2.vercel.app';
  const now = new Date();
  const routes: Array<{ path: string; priority: number; changeFrequency: 'daily' | 'weekly' }> = [
    { path: '', priority: 1.0, changeFrequency: 'daily' },
    { path: '/memberships', priority: 0.9, changeFrequency: 'weekly' },
    { path: '/trainers', priority: 0.9, changeFrequency: 'weekly' },
    { path: '/spaces', priority: 0.8, changeFrequency: 'weekly' },
    { path: '/equipment', priority: 0.8, changeFrequency: 'weekly' },
    { path: '/community', priority: 0.8, changeFrequency: 'daily' },
    { path: '/login', priority: 0.5, changeFrequency: 'weekly' },
  ];

  return routes.map((r) => ({
    url: `${baseUrl}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}
