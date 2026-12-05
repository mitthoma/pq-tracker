'use client';

import { useState } from 'react';

/*
 * Runs the scanner's check against one hostname the visitor types, through
 * /api/check. The server refuses anything that is not a public hostname, and
 * the request is rate limited, so this component only has to say what came
 * back in plain words.
 */

interface Answer {
  host: string;
  result: 'pq' | 'classical' | 'unreachable';
  groups: string[];
  protocol: string | null;
  refusal: string | null;
}

type State = { kind: 'idle' } | { kind: 'busy' } | { kind: 'answer'; answer: Answer } | { kind: 'problem'; text: string };

const PROBLEMS: Record<string, string> = {
  invalid_host: 'That does not look like a domain name. Try something like example.com.',
  cannot_check: 'That name could not be checked. It may not exist, or it does not point at a public address.',
  slow_down: 'Too many checks at once. Try again in a minute.',
  scanner_unavailable: 'The checker is not available right now.',
};

function explain(a: Answer): string {
  if (a.result === 'pq') return `accepts a post-quantum key exchange (${a.groups.join(', ')}).`;
  if (a.result === 'unreachable') return 'could not be reached from this server. That is not a no.';
  if (a.protocol === 'TLSv1.2') return 'did not accept it. It does not offer TLS 1.3, which post-quantum key exchange requires.';
  if (a.refusal === 'ECONNRESET') return 'did not accept it. It dropped the connection when offered post-quantum.';
  return 'did not accept it. It refused the post-quantum offer.';
}

export default function CheckForm() {
  const [host, setHost] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!host.trim() || state.kind === 'busy') return;
    setState({ kind: 'busy' });
    try {
      const res = await fetch(`/api/check?host=${encodeURIComponent(host.trim())}`, { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.result) setState({ kind: 'answer', answer: body as Answer });
      else setState({ kind: 'problem', text: PROBLEMS[body?.error] ?? (res.status === 429 ? PROBLEMS.slow_down : 'The check did not finish. Try again.') });
    } catch {
      setState({ kind: 'problem', text: 'The check did not finish. Try again.' });
    }
  }

  return (
    <section className="block check" aria-labelledby="check-title">
      <h2 className="block-title" id="check-title">Check a site yourself</h2>
      <form className="check-form" onSubmit={submit}>
        <label className="sr" htmlFor="check-host">Domain name</label>
        <input
          id="check-host" className="check-input" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="yourdomain.com" value={host} maxLength={253}
          onChange={(e) => setHost(e.target.value)}
        />
        <button type="submit" className="ex-btn" disabled={state.kind === 'busy' || !host.trim()}>
          {state.kind === 'busy' ? 'Checking' : 'Check'}
        </button>
      </form>
      <p className="check-out" aria-live="polite">
        {state.kind === 'answer' ? (
          <>
            <span className={`pip is-${state.answer.result}`} aria-hidden="true" />
            <span>
              <strong>{state.answer.host}</strong> {explain(state.answer)}
            </span>
          </>
        ) : state.kind === 'problem' ? (
          <span>{state.text}</span>
        ) : state.kind === 'busy' ? (
          <span>Offering it up to four connections. This can take a few seconds.</span>
        ) : null}
      </p>
      <p className="fine">
        One check, made now, from this site&rsquo;s server. Everything in the notes below applies: it is one address, seen from one
        place.
      </p>
    </section>
  );
}
