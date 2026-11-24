import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './src/mocks/server';

// jsdom has no scrolling; the router calls scrollTo on navigation.
window.scrollTo = () => {};

// Same MSW handlers as the browser, served in-process for tests.
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => { cleanup(); server.resetHandlers(); });
afterAll(() => server.close());
