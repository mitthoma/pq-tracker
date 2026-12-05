// Every word on the explainer page lives here, so it can be read, corrected
// and approved in one place. Nothing in this file is generated at runtime.
//
// A claim about the outside world names its sources by id (see
// src/lib/sources.ts). Advice and this site's own framing carry none.

import type { SourceId } from '../../lib/sources.ts';

export type Who = 'person' | 'business' | 'developer';

export const WHO: Array<{ id: Who; pick: string; lane: string }> = [
  { id: 'person', pick: 'I use the internet', lane: 'If you just use the internet' },
  { id: 'business', pick: 'I run a business', lane: 'If you run a business' },
  { id: 'developer', pick: 'I write software', lane: 'If you write software' },
];

/** A sentence or two, and where it comes from. */
export interface Claim {
  text: string;
  sources?: SourceId[];
}

export interface Step {
  title: string;
  body: Claim;
  forYou: Record<Who, Claim>;
}

export const STEPS: Step[] = [
  {
    title: 'Two strangers, one open line',
    body: {
      text: 'When you open a site, your browser and its server have never met. Everything they send crosses networks that belong to other people: your wifi, your provider, and whoever sits in between. Assume all of it can be read.',
    },
    forYou: {
      person: { text: 'This is true of every site you visit, every time.' },
      business: { text: 'This is true for every customer who visits your site, and for every system of yours that talks to another.' },
      developer: { text: 'The threat model is a passive observer on the path who sees every byte.' },
    },
  },
  {
    title: 'They agree on a secret, in public',
    body: {
      text: 'Before sending anything private, the two sides trade a few numbers in plain view, and each does some math on what it received. Both arrive at the same secret key. Someone who saw every number still cannot work out the key, because the math is quick to do and, as far as anyone knows, far too slow to undo. This step is called key exchange.',
      sources: ['rfc-9846'],
    },
    forYou: {
      person: { text: 'Your browser does this in a fraction of a second, every time you see the padlock.' },
      business: { text: 'This is the part your hosting provider or delivery network usually handles for you.' },
      developer: { text: 'Today that is elliptic-curve Diffie-Hellman, on X25519 or a NIST curve, inside the TLS handshake.', sources: ['rfc-9846'] },
    },
  },
  {
    title: 'Everything after that is locked',
    body: {
      text: 'With a shared key, both sides scramble what they send. The watcher still sees traffic go by, but without the key it is noise. This part is not what the news is about. The locks are fine. The question is how the key was agreed.',
      sources: ['nist-pqc-faq'],
    },
    forYou: {
      person: { text: 'Your passwords and card numbers travel inside this.' },
      business: { text: 'Customer data, logins and payments travel inside this.' },
      developer: {
        text: 'Symmetric ciphers like AES are not the concern. NIST’s position is that the known quantum attack gives little or no advantage against AES, and that its current key sizes can stay in use.',
        sources: ['nist-pqc-faq'],
      },
    },
  },
  {
    title: 'The catch: record now, open later',
    body: {
      text: 'The watcher can save the scrambled traffic today and wait. If the math behind the key exchange is ever undone, every saved recording that used it can be opened. A large enough quantum computer would undo it. So would a mathematical shortcut nobody has published. No machine that can do this is known to exist, but what is recorded this year may still matter when one does.',
      sources: ['nist-ir-8547'],
    },
    forYou: {
      person: { text: 'For most of what you do online, a recording opened in ten years is worthless. For medical, legal or financial records, it may not be.' },
      business: { text: 'Ask which of your data would still hurt if someone read it in ten years. That data comes first.' },
      developer: {
        text: 'This is why key exchange is migrated before signatures. A recorded session can be opened later. A signature cannot be forged in the past.',
        sources: ['nist-ir-8547'],
      },
    },
  },
  {
    title: 'The fix: two exchanges at once',
    body: {
      text: 'The upgrade runs the old key exchange and a new one together, and mixes both results into the key. The new one, ML-KEM, rests on a different kind of problem, one about lattices, that no known quantum method solves quickly. To open a recording, someone would have to break both. This is called hybrid post-quantum key exchange, and it is what this site checks for.',
      sources: ['rfc-10024', 'fips-203'],
    },
    forYou: {
      person: {
        text: 'If your browser is up to date, it already does this whenever the site can. There is nothing for you to switch on.',
        sources: ['cloudflare-support'],
      },
      business: { text: 'Often this is one setting at your provider, or already on. The tracker shows which well-known names have it.' },
      developer: {
        text: 'In TLS 1.3 this is the X25519MLKEM768 group. The client’s key share is 1,216 bytes, so the opening message can arrive split across two packets.',
        sources: ['rfc-10024', 'tldr-fail'],
      },
    },
  },
];

export interface Point extends Claim {
  lead: string;
}

export interface Lane {
  points: Point[];
  doThis: string[];
  skipThis: string[];
}

/** The developer lane quotes live numbers from the scan, so it is built at render time. */
export function lanes(stats: { holdouts: number; tls12: number }): Record<Who, Lane> {
  return {
    person: {
      points: [
        {
          lead: 'You do not need to buy or install anything.',
          text: 'Chrome and Edge since version 131, Firefox since 132 on desktop and Safari since 26 use the new key exchange whenever a site offers it. Keeping your browser and phone updated is the whole job.',
          sources: ['cloudflare-support'],
        },
        {
          lead: 'What you type today is protected today.',
          text: 'The risk is a recording being opened years from now. That matters for things that stay sensitive for years, and for little else.',
          sources: ['nist-ir-8547'],
        },
        {
          lead: 'A site that has not switched is not unsafe to use.',
          text: 'It means that site has not made the change at its front door yet. Your connection to it is as protected as it was last month.',
        },
        {
          lead: 'Cryptocurrency is a separate question.',
          text: 'Blockchains rely on the same older cryptography, and they can be upgraded too, but that is a separate project from the web connections this site tracks.',
          sources: ['fed-hndl'],
        },
      ],
      doThis: ['Keep your browser and operating system updated.', 'Use a password manager and two-step login. They protect you from problems that exist today.'],
      skipThis: ['Anything sold to you personally as "quantum-proof".', 'Changing your passwords because of this news. It has nothing to do with them.'],
    },
    business: {
      points: [
        {
          lead: 'Start with a list, not a purchase.',
          text: 'Write down where your business relies on encryption and who runs each piece: website, email, VPN, payments, cloud storage, the software you bought.',
        },
        {
          lead: 'Your front door may already be done.',
          text: 'If your site sits behind a large delivery network, it may already be on. Cloudflare, for one, supports it on every site it serves over TLS 1.3. Look for your provider in the tracker, or ask them.',
          sources: ['cloudflare-pqc'],
        },
        {
          lead: 'Data with a long shelf life comes first.',
          text: 'Health records, legal files, contracts, designs. Anything that would still hurt if read in ten years should move first.',
          sources: ['nist-ir-8547'],
        },
        {
          lead: 'Ask your vendors for dates.',
          text: 'Each one should be able to say when it will support post-quantum key exchange. U.S. federal agencies are already told to write this into their vendor requirements. Put the question in your renewals and new contracts too.',
          sources: ['omb-m-26-15'],
        },
        {
          lead: 'There are deadlines now.',
          text: 'NIST’s transition plan deprecates today’s public-key methods after 2030 and disallows them after 2035. Executive Order 14412 directs U.S. federal agencies to move their high-value and high-impact systems to post-quantum key exchange by December 31, 2030. If you sell to government, or to anyone who does, those dates reach you.',
          sources: ['nist-ir-8547', 'eo-14412', 'omb-m-26-15'],
        },
      ],
      doThis: ['Name one person who owns this.', 'Make the list of systems and vendors.', 'Send the vendor question this quarter.'],
      skipThis: ['A single big replacement project. This gets done one system at a time.', 'Products that promise to make you "quantum-safe" in one step.'],
    },
    developer: {
      points: [
        {
          lead: 'Check TLS 1.3 first.',
          text:
            stats.holdouts > 0
              ? `The hybrid methods are defined for TLS 1.3 only. Of the ${stats.holdouts} tracked sites that do not accept one, ${stats.tls12} are still on TLS 1.2.`
              : 'The hybrid methods are defined for TLS 1.3 only. A server that tops out at TLS 1.2 cannot offer one.',
          sources: ['rfc-10024'],
        },
        {
          lead: 'Then check your TLS stack.',
          text: 'X25519MLKEM768 is on by default in OpenSSL 3.5, Go 1.24, Node 22.20 and 24.5, Caddy 2.10, rustls 0.23.27, and NGINX built against OpenSSL 3.5. Older than that, you upgrade or put something in front.',
          sources: ['cloudflare-support'],
        },
        {
          lead: 'Expect a bigger first packet.',
          text: 'The client’s key share is 1,216 bytes, so the ClientHello can span two packets. Servers and network devices that assume it arrives in one read will reject it. Test before you turn it on.',
          sources: ['rfc-10024', 'tldr-fail'],
        },
        {
          lead: 'Signatures are a separate migration.',
          text: 'Certificates, JWTs and code signing rely on RSA and ECDSA. Their replacements are ML-DSA (FIPS 204) and SLH-DSA (FIPS 205). It is less urgent than key exchange, because a signature cannot be broken retroactively, but start the inventory.',
          sources: ['fips-204', 'fips-205', 'nist-ir-8547'],
        },
        {
          lead: 'Find your public-key cryptography.',
          text: 'JWT signing keys, SSH keys, mutual TLS, KMS keys, package signing. Anything RSA or elliptic-curve goes on the list.',
          sources: ['nist-ir-8547'],
        },
      ],
      doThis: ['node scanner/scan.ts --host yourdomain.com', 'openssl s_client -groups X25519MLKEM768 -connect yourdomain.com:443'],
      skipThis: ['Writing your own hybrid construction. Use the one in your TLS library.'],
    },
  };
}

export interface Myth extends Claim {
  said: string;
}

export const MYTHS: Myth[] = [
  {
    said: 'Quantum computers are breaking encryption right now.',
    text: 'No machine able to do that is known to exist. The worry is traffic recorded today and opened later, and the years it takes to upgrade everything.',
    sources: ['nist-ir-8547'],
  },
  {
    said: 'Post-quantum cryptography needs a quantum computer.',
    text: 'It runs on the phone and laptop you already have. It is ordinary math, chosen because quantum computers are not known to be good at it.',
    sources: ['fips-203'],
  },
  {
    said: 'If a site accepts it, the site is safe.',
    text: 'It means the connection to that site’s front door has the upgrade. It says nothing about what happens behind the door.',
  },
  {
    said: 'AI broke encryption this month.',
    text: 'On December 2, 2026, three U.S. agencies said American AI companies had disclosed discoveries that affect the security of some cryptography in use, and that these do not present an immediate and widespread threat. The statement does not describe the discoveries. The same day, the NSA told national security systems to speed up the move described on this page.',
    sources: ['joint-statement', 'nsa-advisory'],
  },
];

/** What the lattice section says, sourced the same way. */
export const LATTICE_SOURCES: SourceId[] = ['fips-203'];

/** Every source this page cites, in the order they are numbered at the foot of it. */
export const EXPLAINED_SOURCES: SourceId[] = [
  'rfc-9846',
  'nist-pqc-faq',
  'nist-ir-8547',
  'rfc-10024',
  'fips-203',
  'cloudflare-support',
  'tldr-fail',
  'cloudflare-pqc',
  'fed-hndl',
  'omb-m-26-15',
  'eo-14412',
  'fips-204',
  'fips-205',
  'joint-statement',
  'nsa-advisory',
];
