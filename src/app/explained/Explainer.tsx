'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import HandshakeScene from './HandshakeScene';
import LatticeToy from './LatticeToy';
import { Cite, SourceList } from '../Sources';
import { EXPLAINED_SOURCES, LATTICE_SOURCES, MYTHS, STEPS, WHO, lanes, type Claim, type Who } from './content';

interface Stats {
  accepted: number;
  total: number;
  holdouts: number;
  tls12: number;
}

const isWho = (v: string): v is Who => WHO.some((w) => w.id === v);

// The address's #fragment, read on the client only. The server render has none.
const onHashChange = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};
const readHash = () => window.location.hash.slice(1);
const noHash = () => '';

/** A claim's text, followed by the numbers of the sources it rests on. */
function Sourced({ claim }: { claim: Claim }) {
  return (
    <>
      {claim.text}
      <Cite ids={claim.sources} order={EXPLAINED_SOURCES} />
    </>
  );
}

function WhoPicker({ who, onChoose, label, showLabel = false }: { who: Who; onChoose: (next: Who) => void; label: string; showLabel?: boolean }) {
  return (
    <div className="ex-who" role="group" aria-label={label}>
      {showLabel ? <span className="ex-who-q">{label}</span> : null}
      {WHO.map((w) => (
        <button key={w.id} type="button" aria-pressed={who === w.id} className="ex-who-btn" onClick={() => onChoose(w.id)}>
          {w.pick}
        </button>
      ))}
    </div>
  );
}

export default function Explainer({ stats }: { stats: Stats }) {
  const [picked, setWho] = useState<Who | null>(null);
  const fromHash = useSyncExternalStore(onHashChange, readHash, noHash);
  const [step, setStep] = useState(0);

  // A link can carry the reader's choice: /explained#developer
  const who: Who = picked ?? (isWho(fromHash) ? fromHash : 'person');

  const choose = (next: Who) => {
    setWho(next);
    window.history.replaceState(null, '', `#${next}`);
  };

  const current = STEPS[step];
  const lane = lanes(stats)[who];
  const laneTitle = WHO.find((w) => w.id === who)!.lane;

  return (
    <div className="wrap ex">
      <header className="ex-hero">
        <h1 className="plain-title">Post-quantum encryption, without the math</h1>
        <p className="lede">Five steps, one picture you can poke at, and what it means for you.</p>

        <WhoPicker who={who} onChoose={choose} label="Who is asking?" showLabel />
      </header>

      <section
        className="ex-steps"
        aria-label="How a secure connection starts, in five steps"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setStep((s) => Math.min(STEPS.length - 1, s + 1));
          if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
        }}
      >
        <div className="ex-step-copy">
          <p className="ex-num" aria-hidden="true">
            {step + 1}
            <i>/{STEPS.length}</i>
          </p>
          <h2 aria-live="polite">{current.title}</h2>
          <p className="ex-body">
            <Sourced claim={current.body} />
          </p>
          <p className="ex-foryou">
            <Sourced claim={current.forYou[who]} />
          </p>

          <div className="ex-controls">
            <button type="button" className="ex-btn is-quiet" onClick={() => setStep(step - 1)} disabled={step === 0}>
              Back
            </button>
            <button type="button" className="ex-btn" onClick={() => setStep(step + 1)} disabled={step === STEPS.length - 1}>
              Next
            </button>
            <div className="ex-dots">
              {STEPS.map((s, i) => (
                <button key={s.title} type="button" className={`ex-dot${i === step ? ' is-on' : ''}`} aria-label={`Step ${i + 1}: ${s.title}`} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} />
              ))}
            </div>
          </div>
        </div>
        <HandshakeScene step={step} label={`Diagram for step ${step + 1}: ${current.title}`} />
      </section>

      <section className="block">
        <h2 className="block-title">What a lattice is, and why it is hard</h2>
        <div className="ex-lattice">
          <div className="ex-prose">
            <p>
              A lattice is a regular pattern of points, like the corners of floor tiles, except running in many more
              directions than a floor has.
            </p>
            <p>
              Here is the problem the new key exchange leans on. Someone picks a point on the lattice and nudges it
              slightly off. You are shown only the nudged point. Which lattice point did it start from?
            </p>
            <p>
              On a flat page that is trivial. Real systems use hundreds of dimensions instead of two. There, no known
              method finds the starting point in any reasonable time, on any kind of computer, unless you hold a
              secret that makes it easy. That secret is the private key.
              <Cite ids={LATTICE_SOURCES} order={EXPLAINED_SOURCES} />
            </p>
            <p className="fine">
              This is a picture of the idea, not the algorithm. The real thing is ML-KEM, specified by NIST in{' '}
              <a href="https://csrc.nist.gov/pubs/fips/203/final">FIPS 203</a>.
            </p>
          </div>
          <LatticeToy />
        </div>
      </section>

      <section className="block" id="for-you">
        <h2 className="block-title">{laneTitle}</h2>
        <WhoPicker who={who} onChoose={choose} label="Change who is asking" />
        <dl className="ex-points">
          {lane.points.map((p) => (
            <div key={p.lead}>
              <dt>{p.lead}</dt>
              <dd>
                <Sourced claim={p} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="ex-doskip">
          <div>
            <h3>{who === 'developer' ? 'Check your own' : 'Do this'}</h3>
            <ul className={who === 'developer' ? 'is-code' : undefined}>
              {lane.doThis.map((t) => (
                <li key={t}>{who === 'developer' ? <code>{t}</code> : t}</li>
              ))}
            </ul>
            {who === 'developer' ? <p className="fine">The first runs from this site&rsquo;s repo. The second needs OpenSSL 3.5 or newer.</p> : null}
          </div>
          <div>
            <h3>Skip this</h3>
            <ul>
              {lane.skipThis.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">Four things people say</h2>
        <dl className="ex-myths">
          {MYTHS.map((m) => (
            <div key={m.said}>
              <dt>&ldquo;{m.said}&rdquo;</dt>
              <dd>
                <Sourced claim={m} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="fine">
          News coverage of the December 2 statements:{' '}
          <a href="https://www.nbcnews.com/tech/tech-news/tech-giants-statement-upgrade-encryption-ai-advances-anthropic-nsa-rcna612556">NBC News</a>,{' '}
          <a href="https://www.aljazeera.com/news/2026/12/4/tech-giants-sound-alarm-over-encryption-tech-what-you-need-to-know">Al Jazeera</a>.
        </p>
      </section>

      <section className="block ex-cta">
        <p className="ex-cta-count">
          {stats.accepted}
          <i>/{stats.total}</i>
        </p>
        <div>
          <h2 className="block-title">Now see who has made the switch</h2>
          <p className="lede">The tracker checks {stats.total} well-known sites every day and names the ones that have not.</p>
          <p>
            <Link href="/" className="ex-btn">Open the tracker</Link>
          </p>
        </div>
      </section>

      <SourceList order={EXPLAINED_SOURCES} />
    </div>
  );
}
