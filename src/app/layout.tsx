import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Archivo } from 'next/font/google';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], display: 'swap', variable: '--font-archivo' });

const DESCRIPTION =
  'Which banks, exchanges, agencies and tech companies accept a post-quantum key exchange on their public websites. Scanned daily, with the data in the open.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: SITE_NAME, title: SITE_NAME, description: DESCRIPTION, url: SITE_URL },
  twitter: { card: 'summary_large_image', title: SITE_NAME, description: DESCRIPTION },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top">
          <Link href="/" className="brand">{SITE_NAME}</Link>
          <nav aria-label="Primary">
            <Link href="/method">How it works</Link>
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
