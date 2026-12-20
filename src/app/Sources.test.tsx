// @vitest-environment jsdom

// Footnote numbers and the source list at the foot of each page.

import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { SOURCES, type SourceId } from '@/lib/sources';
import { Cite, SourceList } from './Sources';

const ORDER: SourceId[] = ['rfc-10024', 'fips-203', 'nsa-advisory'];

describe('Cite', () => {
  test('renders nothing with no sources', () => {
    const { container: none } = render(<Cite order={ORDER} />);
    expect(none).toBeEmptyDOMElement();
    const { container: empty } = render(<Cite ids={[]} order={ORDER} />);
    expect(empty).toBeEmptyDOMElement();
  });

  test('numbers each source by its place in the page’s list and links to it', () => {
    render(<Cite ids={['nsa-advisory', 'rfc-10024']} order={ORDER} />);
    const links = screen.getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['3', '#source-nsa-advisory'],
      ['1', '#source-rfc-10024'],
    ]);
    expect(links[0]).toHaveAccessibleName(`Source 3: ${SOURCES['nsa-advisory'].title}`);
    expect(links[0].closest('sup')).toHaveClass('cite');
  });

  test('a source missing from the page’s list shows as 0, which the source tests catch', () => {
    render(<Cite ids={['fips-205']} order={ORDER} />);
    expect(screen.getByRole('link')).toHaveTextContent('0');
  });
});

describe('SourceList', () => {
  test('lists each source in the page’s order, with its link, publisher, date and what it is used for', () => {
    render(<SourceList order={ORDER} />);
    const section = screen.getByRole('region', { name: 'Sources' });
    const items = within(section).getAllByRole('listitem');
    expect(items.map((li) => li.id)).toEqual(ORDER.map((id) => `source-${id}`));
    ORDER.forEach((id, i) => {
      const source = SOURCES[id];
      expect(within(items[i]).getByRole('link', { name: source.title })).toHaveAttribute('href', source.url);
      expect(items[i]).toHaveTextContent(`${source.publisher}. ${source.date}.`);
      expect(items[i]).toHaveTextContent(`Used for: ${source.used}`);
    });
  });

  test('points at the data in the repo and at the issue tracker', () => {
    render(<SourceList order={ORDER} />);
    expect(screen.getByRole('link', { name: 'public repo' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/commits/main/data');
    expect(screen.getByRole('link', { name: 'open an issue' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/issues/new');
  });
});
