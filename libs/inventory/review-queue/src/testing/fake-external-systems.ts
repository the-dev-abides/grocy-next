import { setupServer } from 'msw/node';

// This function declares the hooks of the fake external systems of a spec file and returns the fake server. A call that the test did not declare makes the test fail. The code under test can catch the error of such a call: the Grocy client changes it into a problem, and the lookup worker counts it as a miss.
// Thus the `afterEach` hook below makes the test fail.
export function useFakeExternalSystems() {
  const externalSystems = setupServer();
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    externalSystems.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  afterEach(() => {
    externalSystems.resetHandlers();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test did not declare these calls:\n${calls.join('\n')}`,
      );
    }
  });

  afterAll(() => {
    externalSystems.close();
  });

  return externalSystems;
}
