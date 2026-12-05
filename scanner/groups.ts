// Shared by the scanner and the site, so the page always names what is tested.

/** Hybrid groups: a classical exchange combined with ML-KEM (FIPS 203). */
export const HYBRID_GROUPS = ['X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024'];

/** What nearly every server accepts today. Used to tell "no" from "down". */
export const CLASSICAL_GROUPS = 'X25519:prime256v1:secp384r1';
