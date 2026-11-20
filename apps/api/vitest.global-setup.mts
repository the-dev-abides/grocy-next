import type { MockUrls } from '@grocy-next/mocks/start-mocks';

import { startImposterMocks } from '@grocy-next/mocks/start-mocks';

// The two Imposter mocks of the API tests, on two ports of their own, as ADR
// 0015 decided.
export const MOCK_URLS: MockUrls = {
  grocy: 'http://localhost:18082',
  openFacts: 'http://localhost:18083',
};

// Vitest calls this function before the tests and the returned function
// after the tests.
export function setup(): Promise<() => Promise<void>> {
  return startImposterMocks(MOCK_URLS);
}
