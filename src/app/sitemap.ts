import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
import { getSnapshot } from '@/lib/data';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { scannedAt } = await getSnapshot();
  const lastModified = scannedAt ? new Date(scannedAt) : new Date();
  return [
    { url: SITE_URL, lastModified, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/explained`, lastModified, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/method`, lastModified, changeFrequency: 'monthly', priority: 0.6 },
  ];
}
