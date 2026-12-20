// How the scanner's scripts talk to the platform: POST a JSON body with a
// bearer token, and ask again only when asking again might help.
//
// send.ts and report.ts both use this. They differ in how many tries they
// make, how long one may take, and what they do when it fails.

export interface PostOptions {
  url: string;
  token: string;
  body: string;
  /** Tries in total. */
  attempts: number;
  /** How long one try may take. */
  timeoutMs: number;
  /** Who answers, as a failure names it: "the API", "the platform". */
  answerer: string;
  wait?: (ms: number) => Promise<void>;
  fetch?: typeof fetch;
}

/** 201 is a new record and 200 one the platform already had. Anything else is a failure, said in one line. */
export type Posted = { ok: true; status: 200 | 201 } | { ok: false; failure: string };

/** Never throws. Waits 5, 10, 15 ... seconds between tries, and stops early on a 4xx. */
export async function postJson(options: PostOptions): Promise<Posted> {
  const { url, token, body, attempts, timeoutMs, answerer } = options;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const send = options.fetch ?? fetch;
  let failure = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await send(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 201) return { ok: true, status: 201 };
      if (response.status === 200) return { ok: true, status: 200 };
      failure = `${answerer} answered ${response.status} ${(await response.text()).slice(0, 200)}`;
      // A 4xx will not get better by asking again: the token is wrong or the body was refused.
      if (response.status >= 400 && response.status < 500) break;
    } catch (error) {
      failure = `no answer (${error instanceof Error ? error.message : String(error)})`;
    }
    if (attempt < attempts) await wait(attempt * 5_000);
  }
  return { ok: false, failure };
}
