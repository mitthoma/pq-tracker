import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Doto, Instrument_Sans } from 'next/font/google';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

// Doto draws every letter out of dots. On a page about lattice cryptography,
// the numbers are made of the same thing as the picture.
const dots = Doto({ subsets: ['latin'], display: 'swap', variable: '--font-dots' });
const sans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

const DESCRIPTION =
  'Which banks, exchanges, agencies and tech companies accept a post-quantum key exchange on their public websites. Scanned daily, with the data in the open.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: SITE_NAME, title: SITE_NAME, description: DESCRIPTION, url: SITE_URL },
  twitter: { card: 'summary_large_image', title: SITE_NAME, description: DESCRIPTION },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#08080a' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${dots.variable} ${sans.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden="true" />
            {SITE_NAME}
          </Link>
          <nav aria-label="Primary">
            <Link href="/explained">What is post-quantum?</Link>
            <Link href="/method">How the scan works</Link>
            <a href={REPO_URL}>Code and data</a>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <p>
            Built by <a href="https://github.com/mitthoma">Mitchell Thomas</a>. Every scan result is a
            commit in the <a href={REPO_URL}>public repo</a>.
          </p>
          <p>
            Something wrong or missing? <a href={`${REPO_URL}/issues/new`}>Open an issue</a>.
          </p>
        </footer>
      </body>
    </html>
  );
}
