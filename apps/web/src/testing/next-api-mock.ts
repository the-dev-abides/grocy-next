import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

// The shared setup of the page tests: the Next API mock. This file is test code. Production code does not import it.

// The Next API mock answers the HTTP calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a call that no test declared gets a
// network error and never reaches the real network.
export const nextApi = setupServer();

// This function sets up the Next API mock for one spec file. Each spec file
// calls it one time.
export function setUpNextApiMock(): void {
  // Each call that no test declared. A page reads the network error of such
  // a call as "the data did not load", so the test continues. Thus the check
  // after each test fails the test when this list is not empty.
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    nextApi.listen({ onUnhandledFrame: 'error' });
    nextApi.events.on('request:unhandled', ({ request }) => {
      undeclaredCalls.push(`${request.method} ${request.url}`);
    });
  });

  beforeEach(({ onTestFinished }) => {
    // This check runs after the page of the test is gone. A check in
    // `afterEach` stops the removal of the page when it throws, and the next
    // test then fails too.
    onTestFinished(() => {
      const calls = undeclaredCalls.splice(0);
      if (calls.length > 0) {
        throw new Error(
          `The test made calls that it did not declare: ${calls.join(', ')}`,
        );
      }
    });
  });

  afterEach(() => {
    nextApi.resetHandlers();
  });

  afterAll(() => {
    nextApi.events.removeAllListeners();
    nextApi.close();
  });
}
