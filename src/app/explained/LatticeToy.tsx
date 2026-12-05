'use client';

import { useMemo, useState } from 'react';

/*
 * The problem ML-KEM leans on, as a picture: a point on a lattice is nudged
 * slightly off, and you are shown only the nudged point. Which lattice point
 * did it start from? On a flat page it is easy. That is the point.
 */

const W = 440;
const H = 320;
const A = { x: 44, y: 7 }; // the two directions the lattice repeats in
const B = { x: -9, y: 42 };
const MAX_NUDGE = 34;

interface P {
  i: number;
  j: number;
  x: number;
  y: number;
}

export default function LatticeToy() {
  const points = useMemo(() => {
    const out: P[] = [];
    for (let i = -6; i <= 6; i++) {
      for (let j = -4; j <= 4; j++) {
        const x = W / 2 + i * A.x + j * B.x;
        const y = H / 2 + i * A.y + j * B.y;
        if (x > 14 && x < W - 14 && y > 14 && y < H - 14) out.push({ i, j, x, y });
      }
    }
    return out;
  }, []);

  // Fixed starting values so the server and the browser draw the same thing.
  const [secret, setSecret] = useState({ i: 1, j: 0 });
  const [angle, setAngle] = useState(0.9);
  const [size, setSize] = useState(0.32);
  const [guess, setGuess] = useState<P | null>(null);

  const origin = points.find((p) => p.i === secret.i && p.j === secret.j) ?? points[0];
  const nudged = { x: origin.x + Math.cos(angle) * size * MAX_NUDGE, y: origin.y + Math.sin(angle) * size * MAX_NUDGE };
  const right = guess !== null && guess.i === origin.i && guess.j === origin.j;

  const again = () => {
    const inner = points.filter((p) => Math.abs(p.i) <= 2 && Math.abs(p.j) <= 1);
    const next = inner[Math.floor(Math.random() * inner.length)];
    setSecret({ i: next.i, j: next.j });
    setAngle(Math.random() * Math.PI * 2);
    setGuess(null);
  };

  return (
    <div className="ex-toy">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="A lattice of points with one nudged point marked. Click the lattice point you think it started from.">
        <defs>
          <linearGradient id="ex-toy-pearl" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a4ebff" />
            <stop offset="0.5" stopColor="#c9beff" />
            <stop offset="1" stopColor="#ffd6e9" />
          </linearGradient>
        </defs>
        {points.map((p) => {
          const isGuess = guess !== null && guess.i === p.i && guess.j === p.j;
          const isOrigin = guess !== null && p.i === origin.i && p.j === origin.j;
          return (
            <g key={`${p.i},${p.j}`} className="ex-pt" onClick={() => setGuess(p)}>
              <circle cx={p.x} cy={p.y} r="19" fill="transparent" />
              <circle className={`ex-pt-dot${isOrigin ? ' is-origin' : isGuess ? ' is-wrong' : ''}`} cx={p.x} cy={p.y} r={isOrigin || isGuess ? 6 : 3.2} />
            </g>
          );
        })}
        {guess !== null ? <line className="ex-pt-line" x1={origin.x} y1={origin.y} x2={nudged.x} y2={nudged.y} /> : null}
        <circle className="ex-nudged-ring" cx={nudged.x} cy={nudged.y} r="9" />
        <circle className="ex-nudged" cx={nudged.x} cy={nudged.y} r="3.4" />
      </svg>

      <div className="ex-toy-side">
        <p className="ex-toy-say" aria-live="polite">
          {guess === null
            ? 'The ringed point was a lattice point until someone nudged it. Click the one it came from.'
            : right
              ? 'That is the one. On a flat page, anyone can do this.'
              : 'Not that one. The lit point is where it started. Nudge it far enough and even a flat page gets ambiguous.'}
        </p>
        <label className="ex-slider">
          <span>Size of the nudge</span>
          <input
            type="range" min="0.05" max="1" step="0.01" value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setGuess(null);
            }}
          />
        </label>
        <div className="ex-toy-buttons">
          <button type="button" className="ex-btn" onClick={again}>Pick a new point</button>
          <button type="button" className="ex-btn is-quiet" onClick={() => setGuess(origin)}>Show the answer</button>
        </div>
      </div>
    </div>
  );
}
