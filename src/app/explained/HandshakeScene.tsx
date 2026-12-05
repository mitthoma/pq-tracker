// The picture beside each step: a browser, a site, the open line between
// them, and someone watching it. One scene per step. All motion is CSS, and
// every scene's resting state is a sensible still frame for readers who have
// motion turned off.

const WIRE_Y = 106;
const BROWSER_X = 68;
const SITE_X = 372;
const TAP_X = 220;

/** The shared key. Bone when it came from the old exchange alone, pearl when the lattice half is mixed in. */
function Key({ x, hybrid = false }: { x: number; hybrid?: boolean }) {
  return (
    <g>
      <circle className={hybrid ? 'ex-key is-pq' : 'ex-key'} cx={x} cy={WIRE_Y} r="13" />
      {hybrid ? <LatticeGlyph x={x} y={WIRE_Y} dark /> : null}
    </g>
  );
}

function LatticeGlyph({ x, y, dark = false, className }: { x: number; y: number; dark?: boolean; className?: string }) {
  const dots = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) dots.push(<circle key={`${i}${j}`} cx={x + i * 5.5} cy={y + j * 5.5} r="1.7" />);
  }
  return <g className={[dark ? 'ex-glyph is-dark' : 'ex-glyph', className].filter(Boolean).join(' ')}>{dots}</g>;
}

// Saved traffic, drawn as rows of blocks. The widths are fixed, not random,
// so the server and the browser draw the same thing.
const BLOCK_ROWS = [
  [18, 30, 12, 24, 16],
  [26, 14, 22, 10, 28],
  [12, 28, 18, 20, 14],
];

function Blocks({ className, x0 = 162 }: { className: string; x0?: number }) {
  return (
    <g className={className}>
      {BLOCK_ROWS.flatMap((row, r) => {
        let x = x0;
        return row.map((w, i) => {
          const rect = <rect key={`${r}-${i}`} x={x} y={214 + r * 18} width={w} height="9" rx="1.5" style={{ animationDelay: `${(r * 5 + i) * 90}ms` }} />;
          x += w + 5;
          return rect;
        });
      })}
    </g>
  );
}

function Caption({ children, phase }: { children: string; phase?: 'a' | 'b' }) {
  return (
    <text className={phase ? `ex-cap ex-phase-${phase}` : 'ex-cap'} x={TAP_X} y="316" textAnchor="middle">
      {children}
    </text>
  );
}

function Wire({ state }: { state: 'open' | 'locked' | 'pq' }) {
  return <line className={`ex-wire is-${state}`} x1="120" y1={WIRE_Y} x2="320" y2={WIRE_Y} />;
}

function Scene({ step }: { step: number }) {
  switch (step) {
    case 0:
      return (
        <>
          <Wire state="open" />
          <rect className="ex-msg ex-move-r" x="126" y={WIRE_Y - 6} width="22" height="12" rx="2" />
          <rect className="ex-msg ex-move-r" x="126" y={WIRE_Y - 6} width="22" height="12" rx="2" style={{ animationDelay: '-1.5s' }} />
          <rect className="ex-msg ex-move-l" x="292" y={WIRE_Y - 6} width="22" height="12" rx="2" style={{ animationDelay: '-0.7s' }} />
          <Blocks className="ex-blocks is-readable ex-fill-in" />
          <Caption>reads everything</Caption>
        </>
      );
    case 1:
      return (
        <>
          <Wire state="open" />
          <circle className="ex-half ex-swap-r" cx="134" cy={WIRE_Y - 12} r="8" />
          <circle className="ex-half ex-swap-l" cx="306" cy={WIRE_Y + 12} r="8" />
          <g className="ex-after-swap">
            <Key x={BROWSER_X} />
            <Key x={SITE_X} />
          </g>
          <g className="ex-copies">
            <circle className="ex-half" cx="204" cy="234" r="8" />
            <circle className="ex-half" cx="236" cy="234" r="8" />
          </g>
          <Caption>saw both numbers, still has no key</Caption>
        </>
      );
    case 2:
      return (
        <>
          <Wire state="locked" />
          <Key x={BROWSER_X} />
          <Key x={SITE_X} />
          <Blocks className="ex-blocks ex-fill-in" />
          <Caption>sees noise</Caption>
        </>
      );
    case 3:
      return (
        <>
          <Wire state="locked" />
          <Key x={BROWSER_X} />
          <Key x={SITE_X} />
          <Blocks className="ex-blocks ex-crack" />
          <Caption phase="a">today: saved, unreadable</Caption>
          <Caption phase="b">years later: the exchange is undone</Caption>
        </>
      );
    default:
      return (
        <>
          <Wire state="pq" />
          <circle className="ex-half ex-swap-r" cx="134" cy={WIRE_Y - 13} r="7" />
          <LatticeGlyph x={134} y={WIRE_Y + 13} className="ex-swap-r" />
          <Key x={BROWSER_X} hybrid />
          <Key x={SITE_X} hybrid />
          <Blocks className="ex-blocks" x0={138} />
          <circle className="ex-half" cx="276" cy="220" r="7" />
          <line className="ex-strike ex-phase-b" x1="266" y1="230" x2="286" y2="210" />
          <text className="ex-tiny" x="290" y="224">old</text>
          <LatticeGlyph x={276} y={250} />
          <text className="ex-tiny" x="290" y="254">new</text>
          <Caption phase="a">two exchanges mixed into one key</Caption>
          <Caption phase="b">the old one undone: still locked</Caption>
        </>
      );
  }
}

export default function HandshakeScene({ step, label }: { step: number; label: string }) {
  const wide = step === 4;
  return (
    <svg className="ex-scene" viewBox="0 54 440 276" role="img" aria-label={label}>
      <defs>
        <linearGradient id="ex-pearl" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a4ebff" />
          <stop offset="0.5" stopColor="#c9beff" />
          <stop offset="1" stopColor="#ffd6e9" />
        </linearGradient>
        {/* A flat line has no height, so its gradient has to be measured against the drawing instead. */}
        <linearGradient id="ex-pearl-wire" gradientUnits="userSpaceOnUse" x1="120" y1="0" x2="320" y2="0">
          <stop offset="0" stopColor="#a4ebff" />
          <stop offset="0.5" stopColor="#c9beff" />
          <stop offset="1" stopColor="#ffd6e9" />
        </linearGradient>
      </defs>

      <rect className="ex-node" x="16" y="70" width="104" height="72" rx="5" />
      <text className="ex-label" x={BROWSER_X} y="164" textAnchor="middle">Your browser</text>
      <rect className="ex-node" x="320" y="70" width="104" height="72" rx="5" />
      <text className="ex-label" x={SITE_X} y="164" textAnchor="middle">The site</text>

      <line className="ex-tap" x1={TAP_X} y1={WIRE_Y} x2={TAP_X} y2="196" />
      <rect className="ex-node" x={wide ? 126 : 150} y="196" width={wide ? 188 : 140} height="76" rx="5" />
      <text className="ex-label" x={TAP_X} y="294" textAnchor="middle">Anyone in between</text>

      {/* The key restarts the scene's animations whenever the step changes. */}
      <g key={step}>
        <Scene step={step} />
      </g>
    </svg>
  );
}
