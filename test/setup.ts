// Runs before every test file. Adds the DOM matchers (toBeInTheDocument and
// friends) and unmounts anything a component test rendered.

import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
