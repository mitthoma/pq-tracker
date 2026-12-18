import { reasonFor, type Reason } from '../../scanner/summary.ts';

// Kept apart from data.ts, which imports JSON files, so that it can be tested with node --test.

const SENTENCES: Record<Reason, string> = {
  tls12: 'Does not offer TLS 1.3, which post-quantum key exchange requires',
  refused: 'Refused the post-quantum offer',
  dropped: 'Dropped the connection when offered post-quantum',
  timeout: 'Did not answer the post-quantum offer',
  other: 'No post-quantum key exchange completed',
};

/** Why a site landed in "classical only", in words a non-specialist can follow. */
export function explainRefusal(row: { status: string; protocol: string | null; refusal?: string | null }): string {
  return SENTENCES[reasonFor(row) ?? 'other'];
}

// The same reasons, as the end of a sentence that starts with the hostname.
const CHECK_SENTENCES: Record<Reason, string> = {
  tls12: 'did not accept it. It does not offer TLS 1.3, which post-quantum key exchange requires.',
  refused: 'did not accept it. It refused the post-quantum offer.',
  dropped: 'did not accept it. It dropped the connection when offered post-quantum.',
  timeout: 'did not accept it. It did not answer the post-quantum offer.',
  other: 'did not accept it. No post-quantum key exchange completed.',
};

/** What the "check a site yourself" form says after the hostname, for one answer from /api/check. */
export function explainCheck(answer: { result: string; groups: string[]; protocol: string | null; refusal?: string | null }): string {
  if (answer.result === 'pq') return `accepts a post-quantum key exchange (${answer.groups.join(', ')}).`;
  if (answer.result === 'unreachable') return 'could not be reached from this server. That is not a no.';
  return CHECK_SENTENCES[reasonFor({ status: 'classical', protocol: answer.protocol, refusal: answer.refusal }) ?? 'other'];
}
