export const SITE_NAME = 'Post-Quantum Tracker';
export const REPO_URL = 'https://github.com/mitthoma/pq-tracker';

// Set NEXT_PUBLIC_SITE_URL in Vercel once the domain is attached.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000');
