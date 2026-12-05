import type { Metadata } from 'next';
import Explainer from './Explainer';
import { getSnapshot } from '@/lib/data';

export const metadata: Metadata = {
  title: 'Post-quantum encryption, explained',
  description:
    'Post-quantum encryption without the math: how a secure connection starts, what changes, and what it means if you use the internet, run a business or write software.',
};

export default function Explained() {
  const snap = getSnapshot();
  const holdouts = snap.sectors.flatMap((s) => s.rows).filter((r) => r.status === 'classical');
  return (
    <Explainer
      stats={{
        accepted: snap.pq,
        total: snap.total,
        holdouts: holdouts.length,
        tls12: holdouts.filter((r) => r.protocol === 'TLSv1.2').length,
      }}
    />
  );
}
