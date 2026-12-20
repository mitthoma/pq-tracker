// @vitest-environment jsdom

// The explainer page's client side: who is asking, the five steps, and the
// numbers it is given from the scan.

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import Explainer from './Explainer';
import { EXPLAINED_SOURCES, STEPS, WHO } from './content';

const STATS = { accepted: 436, total: 492, holdouts: 56, tls12: 21 };

beforeEach(() => {
  window.history.replaceState(null, '', '/explained');
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
});

const pickers = () => [screen.getByRole('group', { name: 'Who is asking?' }), screen.getByRole('group', { name: 'Change who is asking' })];
const stepTitle = () => screen.getByRole('heading', { level: 2, name: (_, el) => el.closest('.ex-step-copy') !== null });

describe('who is asking', () => {
  test('starts as someone who uses the internet, in both pickers', () => {
    render(<Explainer stats={STATS} />);
    for (const group of pickers()) {
      expect(within(group).getByRole('button', { name: 'I use the internet' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(group).getByRole('button', { name: 'I run a business' })).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.getByRole('heading', { name: 'If you just use the internet' })).toBeInTheDocument();
  });

  test('choosing a reader changes both pickers, the advice and the address', async () => {
    const user = userEvent.setup();
    render(<Explainer stats={STATS} />);
    await user.click(within(pickers()[0]).getByRole('button', { name: 'I run a business' }));
    for (const group of pickers()) expect(within(group).getByRole('button', { name: 'I run a business' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'If you run a business' })).toBeInTheDocument();
    expect(screen.getByText('Name one person who owns this.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#business');

    await user.click(within(pickers()[1]).getByRole('button', { name: 'I write software' }));
    expect(window.location.hash).toBe('#developer');
    expect(screen.getByRole('heading', { name: 'Check your own' })).toBeInTheDocument();
  });

  test('a link can open the page for a reader: /explained#developer', () => {
    window.history.replaceState(null, '', '/explained#developer');
    render(<Explainer stats={STATS} />);
    expect(screen.getByRole('heading', { name: 'If you write software' })).toBeInTheDocument();
    expect(within(pickers()[0]).getByRole('button', { name: 'I write software' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('an address that names nobody is ignored', () => {
    window.history.replaceState(null, '', '/explained#nobody');
    render(<Explainer stats={STATS} />);
    expect(screen.getByRole('heading', { name: 'If you just use the internet' })).toBeInTheDocument();
  });

  test('the developer advice shows commands as code, and quotes the scan’s numbers', async () => {
    const user = userEvent.setup();
    const { container } = render(<Explainer stats={STATS} />);
    await user.click(within(pickers()[0]).getByRole('button', { name: 'I write software' }));
    const code = [...container.querySelectorAll('.ex-doskip code')].map((c) => c.textContent);
    expect(code).toEqual(['node scanner/scan.ts --host yourdomain.com', 'openssl s_client -groups X25519MLKEM768 -connect yourdomain.com:443']);
    expect(screen.getByText(/Of the 56 tracked sites that do not accept one, 21 are still on TLS 1\.2\./)).toBeInTheDocument();
    expect(screen.getByText(/The first runs from this site’s repo/)).toBeInTheDocument();
  });

  test('with no holdouts, the developer advice does not quote a count', async () => {
    const user = userEvent.setup();
    render(<Explainer stats={{ ...STATS, holdouts: 0, tls12: 0 }} />);
    await user.click(within(pickers()[0]).getByRole('button', { name: 'I write software' }));
    expect(screen.getByText(/A server that tops out at TLS 1\.2 cannot offer one\./)).toBeInTheDocument();
  });

  test('every reader has a lane with points, things to do and things to skip', async () => {
    const user = userEvent.setup();
    const { container } = render(<Explainer stats={STATS} />);
    for (const who of WHO) {
      await user.click(within(pickers()[1]).getByRole('button', { name: who.pick }));
      expect(screen.getByRole('heading', { name: who.lane })).toBeInTheDocument();
      expect(container.querySelectorAll('.ex-points dt').length).toBeGreaterThan(0);
      expect(container.querySelectorAll('.ex-doskip ul')[0].children.length).toBeGreaterThan(0);
      expect(container.querySelectorAll('.ex-doskip ul')[1].children.length).toBeGreaterThan(0);
    }
  });
});

describe('the five steps', () => {
  test('start at step one, with Back disabled', () => {
    render(<Explainer stats={STATS} />);
    expect(stepTitle()).toHaveTextContent(STEPS[0].title);
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: `Step 1: ${STEPS[0].title}` })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('img', { name: `Diagram for step 1: ${STEPS[0].title}` })).toBeInTheDocument();
  });

  test('Next and Back move one step, and stop at the ends', async () => {
    const user = userEvent.setup();
    render(<Explainer stats={STATS} />);
    const next = screen.getByRole('button', { name: 'Next' });
    for (let i = 1; i < STEPS.length; i++) {
      await user.click(next);
      expect(stepTitle()).toHaveTextContent(STEPS[i].title);
    }
    expect(next).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(stepTitle()).toHaveTextContent(STEPS[STEPS.length - 2].title);
  });

  test('a dot jumps to its step', async () => {
    const user = userEvent.setup();
    render(<Explainer stats={STATS} />);
    await user.click(screen.getByRole('button', { name: `Step 4: ${STEPS[3].title}` }));
    expect(stepTitle()).toHaveTextContent(STEPS[3].title);
    expect(screen.getByRole('button', { name: `Step 4: ${STEPS[3].title}` })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: `Step 1: ${STEPS[0].title}` })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('img', { name: `Diagram for step 4: ${STEPS[3].title}` })).toBeInTheDocument();
  });

  test('the arrow keys move between steps and stop at the ends', () => {
    render(<Explainer stats={STATS} />);
    const steps = screen.getByRole('region', { name: 'How a secure connection starts, in five steps' });
    fireEvent.keyDown(steps, { key: 'ArrowLeft' });
    expect(stepTitle()).toHaveTextContent(STEPS[0].title);
    for (let i = 0; i < STEPS.length + 2; i++) fireEvent.keyDown(steps, { key: 'ArrowRight' });
    expect(stepTitle()).toHaveTextContent(STEPS[STEPS.length - 1].title);
    fireEvent.keyDown(steps, { key: 'ArrowLeft' });
    expect(stepTitle()).toHaveTextContent(STEPS[STEPS.length - 2].title);
    fireEvent.keyDown(steps, { key: 'Enter' });
    expect(stepTitle()).toHaveTextContent(STEPS[STEPS.length - 2].title);
  });

  test('each step speaks to the reader chosen', async () => {
    const user = userEvent.setup();
    const { container } = render(<Explainer stats={STATS} />);
    expect(container.querySelector('.ex-foryou')).toHaveTextContent(STEPS[0].forYou.person.text);
    await user.click(within(pickers()[0]).getByRole('button', { name: 'I write software' }));
    expect(container.querySelector('.ex-foryou')).toHaveTextContent(STEPS[0].forYou.developer.text);
  });
});

describe('the rest of the page', () => {
  test('shows the scan’s numbers and links back to the tracker', () => {
    render(<Explainer stats={STATS} />);
    expect(screen.getByText(/checks 492 well-known sites every day/)).toBeInTheDocument();
    expect(document.querySelector('.ex-cta-count')).toHaveTextContent('436/492');
    expect(screen.getByRole('link', { name: 'Open the tracker' })).toHaveAttribute('href', '/');
  });

  test('lists every source the page cites, in order', () => {
    render(<Explainer stats={STATS} />);
    const items = document.querySelectorAll('#sources ol > li');
    expect([...items].map((li) => li.id)).toEqual(EXPLAINED_SOURCES.map((id) => `source-${id}`));
  });

  test('every footnote number points at a source listed on the page', () => {
    render(<Explainer stats={STATS} />);
    const notes = document.querySelectorAll('sup.cite a');
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
      const target = note.getAttribute('href')!.slice(1);
      expect(document.getElementById(target)).not.toBeNull();
      expect(Number(note.textContent)).toBeGreaterThan(0);
    }
  });
});
