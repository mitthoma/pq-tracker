// @vitest-environment jsdom

// The "check a site yourself" form, with /api/check replaced by a fake fetch.
// The wording for a timeout and for an unexplained refusal is left out on
// purpose: pull request #30 changes it.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import CheckForm from './CheckForm';

const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetch.mockReset();
  vi.stubGlobal('fetch', fetch);
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (body: Record<string, unknown>) => json(200, { host: 'example.com', groups: [], protocol: 'TLSv1.3', refusal: null, checkedAt: '2026-12-20T00:00:00.000Z', ...body });

function setup() {
  const user = userEvent.setup();
  render(<CheckForm />);
  const input = screen.getByLabelText('Domain name');
  const button = screen.getByRole('button', { name: 'Check' });
  const output = document.querySelector('.check-out') as HTMLElement;
  return { user, input, button, output };
}

async function check(text: string) {
  const parts = setup();
  await parts.user.type(parts.input, text);
  await parts.user.click(parts.button);
  return parts;
}

describe('the form', () => {
  test('has a heading, a labelled input and a button that waits for input', () => {
    const { input, button, output } = setup();
    expect(screen.getByRole('heading', { name: 'Check a site yourself' })).toBeInTheDocument();
    expect(input).toHaveAttribute('maxlength', '253');
    expect(input).toHaveAttribute('placeholder', 'yourdomain.com');
    expect(button).toBeDisabled();
    expect(output).toHaveAttribute('aria-live', 'polite');
    expect(output).toBeEmptyDOMElement();
  });

  test('spaces alone do not enable the button', async () => {
    const { user, input, button } = setup();
    await user.type(input, '   ');
    expect(button).toBeDisabled();
  });

  test('sends the trimmed name, encoded, and asks for no cached answer', async () => {
    fetch.mockResolvedValue(answer({ result: 'pq', groups: ['X25519MLKEM768'] }));
    await check('  a.example/path?x=1&y=2 ');
    expect(fetch).toHaveBeenCalledWith('/api/check?host=a.example%2Fpath%3Fx%3D1%26y%3D2', { cache: 'no-store' });
  });

  test('pressing Enter submits too', async () => {
    fetch.mockResolvedValue(answer({ result: 'pq', groups: ['X25519MLKEM768'] }));
    const { user, input } = setup();
    await user.type(input, 'example.com{Enter}');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('while a check runs, says so, disables the button and ignores a second submit', async () => {
    let finish: (r: Response) => void = () => {};
    fetch.mockReturnValue(new Promise<Response>((done) => (finish = done)));
    const { user, input, button, output } = await check('example.com');
    expect(button).toHaveTextContent('Checking');
    expect(button).toBeDisabled();
    expect(output).toHaveTextContent('Offering it up to four connections. This can take a few seconds.');
    await user.type(input, '{Enter}');
    expect(fetch).toHaveBeenCalledTimes(1);
    finish(answer({ result: 'pq', groups: ['X25519MLKEM768'] }));
    await waitFor(() => expect(button).toHaveTextContent('Check'));
    expect(button).toBeEnabled();
  });
});

describe('answers', () => {
  test('a site that accepts is named with the methods it accepted', async () => {
    fetch.mockResolvedValue(answer({ result: 'pq', groups: ['X25519MLKEM768', 'SecP256r1MLKEM768'] }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('example.com accepts a post-quantum key exchange (X25519MLKEM768, SecP256r1MLKEM768).'));
    expect(output.querySelector('strong')).toHaveTextContent('example.com');
    expect(output.querySelector('.pip')).toHaveClass('is-pq');
  });

  test('a site that could not be reached is not called a no', async () => {
    fetch.mockResolvedValue(answer({ result: 'unreachable', protocol: null }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('example.com could not be reached from this server. That is not a no.'));
    expect(output.querySelector('.pip')).toHaveClass('is-unreachable');
  });

  test('a TLS 1.2 site is told why it cannot accept', async () => {
    fetch.mockResolvedValue(answer({ result: 'classical', protocol: 'TLSv1.2', refusal: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION' }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('did not accept it. It does not offer TLS 1.3, which post-quantum key exchange requires.'));
    expect(output.querySelector('.pip')).toHaveClass('is-classical');
  });

  test('a site that dropped the connection is told so', async () => {
    fetch.mockResolvedValue(answer({ result: 'classical', refusal: 'ECONNRESET' }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('did not accept it. It dropped the connection when offered post-quantum.'));
  });

  test('a site that refused with a handshake failure is told so', async () => {
    fetch.mockResolvedValue(answer({ result: 'classical', refusal: 'ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE' }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('did not accept it. It refused the post-quantum offer.'));
  });

  test('the name shown is the one the server checked, not what was typed', async () => {
    fetch.mockResolvedValue(answer({ host: 'www.example.com', result: 'pq', groups: ['X25519MLKEM768'] }));
    const { output } = await check('HTTPS://WWW.EXAMPLE.COM/');
    await waitFor(() => expect(output.querySelector('strong')).toHaveTextContent('www.example.com'));
  });

  test('a second check replaces the first answer', async () => {
    fetch.mockResolvedValueOnce(answer({ result: 'pq', groups: ['X25519MLKEM768'] }));
    fetch.mockResolvedValueOnce(json(400, { error: 'invalid_host' }));
    const { user, button, output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('accepts'));
    await user.click(button);
    await waitFor(() => expect(output).toHaveTextContent('That does not look like a domain name.'));
    expect(output).not.toHaveTextContent('accepts');
  });
});

describe('problems', () => {
  test.each([
    [400, 'invalid_host', 'That does not look like a domain name. Try something like example.com.'],
    [400, 'cannot_check', 'That name could not be checked. It may not exist, or it does not point at a public address.'],
    [429, 'slow_down', 'Too many checks at once. Try again in a minute.'],
    [503, 'scanner_unavailable', 'The checker is not available right now.'],
  ])('%i %s is explained in plain words', async (status, error, text) => {
    fetch.mockResolvedValue(json(status, { error }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent(text));
    expect(output.querySelector('.pip')).toBeNull();
  });

  test('a 429 with no readable body is still "slow down"', async () => {
    fetch.mockResolvedValue(new Response('Too Many Requests', { status: 429 }));
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('Too many checks at once. Try again in a minute.'));
  });

  test.each([
    ['an unknown error code', () => json(500, { error: 'something_else' })],
    ['a body that is not JSON', () => new Response('<html>Bad gateway</html>', { status: 502 })],
    ['a 200 with no result in it', () => json(200, { host: 'example.com' })],
  ])('%s is "did not finish"', async (_, reply) => {
    fetch.mockResolvedValue(reply());
    const { output } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('The check did not finish. Try again.'));
  });

  test('a request that never reaches the server is "did not finish", and the form can be used again', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const { output, button } = await check('example.com');
    await waitFor(() => expect(output).toHaveTextContent('The check did not finish. Try again.'));
    expect(button).toBeEnabled();
  });
});
