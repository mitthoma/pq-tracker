// @vitest-environment jsdom

// The diagram beside each step. It is a picture, so this only checks that
// every step draws, is labelled, and draws something different from the
// step before it.

import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import HandshakeScene from './HandshakeScene';
import { STEPS } from './content';

test('every step draws a labelled picture with the three parties in it', () => {
  for (let step = 0; step < STEPS.length; step++) {
    const { unmount } = render(<HandshakeScene step={step} label={`Diagram ${step}`} />);
    const svg = screen.getByRole('img', { name: `Diagram ${step}` });
    expect(svg).toHaveTextContent('Your browser');
    expect(svg).toHaveTextContent('The site');
    expect(svg).toHaveTextContent('Anyone in between');
    unmount();
  }
});

test('each step draws something different', () => {
  const drawn = STEPS.map((_, step) => {
    const { container, unmount } = render(<HandshakeScene step={step} label="d" />);
    const html = container.innerHTML;
    unmount();
    return html;
  });
  expect(new Set(drawn).size).toBe(STEPS.length);
});

test('the last step widens the box in the middle for the hybrid key', () => {
  const width = (step: number) => {
    const { container, unmount } = render(<HandshakeScene step={step} label="d" />);
    const box = container.querySelectorAll('rect.ex-node')[2];
    const value = box.getAttribute('width');
    unmount();
    return value;
  };
  expect(width(0)).toBe('140');
  expect(width(STEPS.length - 1)).toBe('188');
});

test('a step past the end draws the frame without failing', () => {
  render(<HandshakeScene step={99} label="d" />);
  expect(screen.getByRole('img', { name: 'd' })).toHaveTextContent('Your browser');
});
