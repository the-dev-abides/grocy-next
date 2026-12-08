import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';

import { apiServer } from './testing/api-server';

// jsdom has no `AudioContext`. The scan feedback makes one on the first pointer
// or key event, and it plays no tone while the state is `suspended`.
class FakeAudioContext {
  readonly state = 'suspended';

  resume(): Promise<void> {
    return Promise.resolve();
  }
}
vi.stubGlobal('AudioContext', FakeAudioContext);

// A browser resolves a relative URL against the address of the page. The
// `Request` of Node refuses a relative URL, and the API slice calls relative
// URLs. This class gives the tests the behaviour of the browser.
class BrowserRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      typeof input === 'string' ? new URL(input, location.href) : input,
      init,
    );
  }
}
vi.stubGlobal('Request', BrowserRequest);

// The calls that no handler of the running test answered. RTK Query catches a
// failed request and only stores the error. Thus the test itself does not see
// the error of an undeclared call, and the code below makes the test fail.
const undeclaredCalls: string[] = [];

beforeAll(() => {
  apiServer.listen({
    onUnhandledFrame: async ({ frame }) => {
      undeclaredCalls.push(await frame.getUnhandledMessage());
      throw new Error('The test did not declare this call.');
    },
  });
});

afterEach(() => {
  // The page polls the API. It must stop before its handlers go.
  cleanup();
  apiServer.resetHandlers();
  const calls = undeclaredCalls.splice(0);
  if (calls.length > 0) {
    throw new Error(
      `The test did not declare these calls:\n${calls.join('\n')}`,
    );
  }
});

afterAll(() => {
  apiServer.close();
});
