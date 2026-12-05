// Every outside fact on this site points at one of these. Primary documents
// come first: the standard, the order, the agency's own statement. A source
// goes in this file only after someone has opened it and read the part cited.

export interface Source {
  title: string;
  publisher: string;
  date: string;
  url: string;
  /** What this site takes from it, so a reader knows where to look. */
  used: string;
}

export const SOURCES = {
  'nsa-advisory': {
    title: 'NSA Advises Immediate Transition to Post-Quantum Cryptography to Protect National Security Systems',
    publisher: 'National Security Agency',
    date: 'December 2, 2026',
    url: 'https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/',
    used: 'Who the advisory is addressed to and what it tells them to do.',
  },
  'joint-statement': {
    title: 'Joint Statement from ONCD, NSA, and CISA on Recent Advances in Cryptographic and Cybersecurity Capabilities',
    publisher: 'Office of the National Cyber Director, NSA and CISA',
    date: 'December 2, 2026',
    url: 'https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662453/joint-statement-from-oncd-nsa-and-cisa-on-recent-advances-in-cryptographic-and/',
    used: 'That AI companies disclosed discoveries affecting some cryptography in use, and that the agencies do not see an immediate and widespread threat.',
  },
  'nist-ir-8547': {
    title: 'NIST IR 8547: Transition to Post-Quantum Cryptography Standards',
    publisher: 'National Institute of Standards and Technology',
    date: 'October 2026',
    url: 'https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf',
    used: 'The 2030 and 2035 dates (tables 2 and 4), that no quantum computer able to break today’s methods exists yet, and why key exchange moves before signatures (sections 1, 3 and 4).',
  },
  'eo-14412': {
    title: 'Executive Order 14412: Securing the Nation Against Advanced Cryptographic Attacks',
    publisher: 'Federal Register',
    date: 'Signed June 22, 2026',
    url: 'https://www.federalregister.gov/documents/2026/06/25/2026-12909/securing-the-nation-against-advanced-cryptographic-attacks',
    used: 'The December 31, 2030 and December 31, 2031 deadlines for federal high-value and high-impact systems (section 4(b)).',
  },
  'omb-m-26-15': {
    title: 'M-26-15: Execution of the Migration to Post-Quantum Cryptography',
    publisher: 'Office of Management and Budget',
    date: 'June 24, 2026',
    url: 'https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf',
    used: 'How federal agencies are told to carry out the order, including putting post-quantum requirements on their vendors.',
  },
  'fips-203': {
    title: 'FIPS 203: Module-Lattice-Based Key-Encapsulation Mechanism Standard',
    publisher: 'National Institute of Standards and Technology',
    date: 'August 2024',
    url: 'https://csrc.nist.gov/pubs/fips/203/final',
    used: 'The definition of ML-KEM and the lattice problem its security rests on.',
  },
  'fips-204': {
    title: 'FIPS 204: Module-Lattice-Based Digital Signature Standard',
    publisher: 'National Institute of Standards and Technology',
    date: 'August 2024',
    url: 'https://csrc.nist.gov/pubs/fips/204/final',
    used: 'ML-DSA, one of the two standardized post-quantum signature methods.',
  },
  'fips-205': {
    title: 'FIPS 205: Stateless Hash-Based Digital Signature Standard',
    publisher: 'National Institute of Standards and Technology',
    date: 'August 2024',
    url: 'https://csrc.nist.gov/pubs/fips/205/final',
    used: 'SLH-DSA, the other standardized post-quantum signature method.',
  },
  'rfc-10024': {
    title: 'RFC 10024: Post-Quantum Traditional (PQ/T) Hybrid Key Agreement Mechanisms for TLS 1.3',
    publisher: 'Internet Engineering Task Force',
    date: 'August 2026',
    url: 'https://www.rfc-editor.org/info/rfc10024/',
    used: 'The three hybrid methods this site tests for, that they are defined for TLS 1.3, how the two results are combined, and the size of each key share.',
  },
  'rfc-9846': {
    title: 'RFC 9846: The Transport Layer Security (TLS) Protocol Version 1.3',
    publisher: 'Internet Engineering Task Force',
    date: 'July 2026',
    url: 'https://www.rfc-editor.org/info/rfc9846',
    used: 'How a TLS connection agrees on a key before anything private is sent.',
  },
  'nist-pqc-faq': {
    title: 'Post-Quantum Cryptography: Frequently Asked Questions',
    publisher: 'National Institute of Standards and Technology',
    date: 'Read December 5, 2026',
    url: 'https://csrc.nist.gov/projects/post-quantum-cryptography/faqs',
    used: 'That AES with its current key sizes can stay in use, and that a hybrid key is meant to stay secure if either of its two parts does.',
  },
  'cloudflare-support': {
    title: 'Post-quantum cryptography support',
    publisher: 'Cloudflare developer documentation',
    date: 'Read December 5, 2026',
    url: 'https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/',
    used: 'Which browser, library, runtime and server versions turn the hybrid key exchange on by default.',
  },
  'cloudflare-pqc': {
    title: 'Post-quantum cryptography',
    publisher: 'Cloudflare developer documentation',
    date: 'Read December 5, 2026',
    url: 'https://developers.cloudflare.com/ssl/post-quantum-cryptography/',
    used: 'That every site Cloudflare serves over TLS 1.3 supports the hybrid key exchange.',
  },
  'tldr-fail': {
    title: 'tldr.fail',
    publisher: 'tldr.fail project',
    date: 'Read December 5, 2026',
    url: 'https://tldr.fail',
    used: 'That a post-quantum ClientHello can arrive split across packets, and that some servers and network devices reject it when it does.',
  },
  'fed-hndl': {
    title: '“Harvest Now Decrypt Later”: Examining Post-Quantum Cryptography and the Data Privacy Risks for Distributed Ledger Networks',
    publisher: 'Federal Reserve Board, Finance and Economics Discussion Series (Mascelli and Rodden)',
    date: 'September 2025',
    url: 'https://www.federalreserve.gov/econres/feds/harvest-now-decrypt-later-examining-post-quantum-cryptography-and-the-data-privacy-risks-for-distributed-ledger-networks.htm',
    used: 'That blockchains such as Bitcoin rely on today’s cryptography and face their own, separate upgrade.',
  },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;

/** The number a source carries on a page: its position in that page's list. Zero means the page forgot to list it. */
export function sourceNumber(order: readonly SourceId[], id: SourceId): number {
  return order.indexOf(id) + 1;
}
