import { ImageResponse } from 'next/og';
import { getSnapshot, widestSector } from '@/lib/data';
import { SITE_NAME } from '@/lib/site';

export const alt = SITE_NAME;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const BG = '#08080a';
const LINE = '#4a474f';
const INK = '#ece8e1';
const INK2 = '#8f8c86';
const PEARL = ['#a4ebff', '#c9beff', '#ffd6e9', '#fff1c7'];

// The picture a link to this site shows when shared: the sentence, and the
// same lattice as the home page.
export default async function Image() {
  const snap = await getSnapshot();
  const scanned = Boolean(snap.scannedAt && snap.total > 0);
  const line = scanned
    ? `${snap.pq} of ${snap.total} tracked sites accept a post-quantum key exchange.`
    : 'Who has turned on post-quantum key exchange.';
  const date = snap.scannedAt
    ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(snap.scannedAt))
    : '';
  const CELL = 17;
  const GAP = 5;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: BG, color: INK, padding: 64 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 560 }}>
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 24, color: INK2 }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: PEARL[1], marginRight: 14 }} />
            {SITE_NAME}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', fontSize: 58, lineHeight: 1.12, letterSpacing: -1.5 }}>
            {line.split(' ').map((word, i) => (
              // One box per word, so "post-quantum" cannot break at its hyphen.
              <div key={i} style={{ display: 'flex', marginRight: 16 }}>{word}</div>
            ))}
          </div>
          <div style={{ display: 'flex', fontSize: 22, color: INK2 }}>{date ? `Scanned ${date}` : ' '}</div>
        </div>
        {scanned ? (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', marginLeft: 56 }}>
            {snap.sectors.map((sector, si) => (
              <div key={sector.id} style={{ display: 'flex', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ display: 'flex', width: widestSector * (CELL + GAP) }}>
                  {sector.rows.map((row, i) => {
                    const lit = row.status === 'pq';
                    const color = PEARL[(i + si) % PEARL.length];
                    return (
                      <div
                        key={row.host}
                        style={{
                          width: CELL,
                          height: CELL,
                          marginRight: GAP,
                          borderRadius: CELL / 2,
                          background: lit ? color : 'transparent',
                          border: `1.5px solid ${lit ? color : LINE}`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    ),
    size,
  );
}
