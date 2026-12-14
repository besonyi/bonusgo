import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { i18n } from '../i18n';

// jsdom has no layout; the app scrolls to the top on navigation.
window.scrollTo = () => {};

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('ro');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
