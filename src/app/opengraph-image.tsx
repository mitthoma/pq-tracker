import { ImageResponse } from 'next/og';
import { getSnapshot } from '@/lib/data';
import { SITE_NAME } from '@/lib/site';

export const alt = SITE_NAME;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// The picture a link to this site shows when shared.
export default function Image() {
  const snap = getSnapshot();
  const line =
    snap.scannedAt && snap.total > 0
      ? `${snap.pq} of ${snap.total} tracked sites accept a post-quantum key exchange.`
      : 'Who has turned on post-quantum key exchange.';
  const date = snap.scannedAt
    ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(snap.scannedAt))
    : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 72,
          background: '#2438C8',
          color: '#FFFFFF',
        }}
      >
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 600 }}>{SITE_NAME}</div>
        <div style={{ display: 'flex', fontSize: 84, fontWeight: 700, lineHeight: 1.04, letterSpacing: -1.5 }}>
          {line}
        </div>
        <div style={{ display: 'flex', fontSize: 30, opacity: 0.85 }}>
          {date ? `Scanned ${date}. Banks, exchanges, agencies, tech.` : 'Banks, exchanges, agencies, tech.'}
        </div>
      </div>
    ),
    size,
  );
}
