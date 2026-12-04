import { setUpTestApp } from '../testing/test-app.ts';

// The start check of the two lookup variables of ADR 0011 and
// `docs/development.md`. `BARCODE_LOOKUP` turns the online barcode lookup on
// or off. `OPEN_FACTS_URL` sets the Open Facts base URL. Ticket #154 says that
// a wrong value stops the start of the app. Each test sets both variables, so
// the shell environment cannot change a result.
const startApp = setUpTestApp();

describe('the lookup variables at the start of the app', () => {
  it('stops the start when BARCODE_LOOKUP is not on or off', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'yes');
    vi.stubEnv('OPEN_FACTS_URL', 'http://open-facts.test');

    // Act
    const start = startApp();

    // Assert
    // No spec gives the text of the message. The check needs only the name of
    // the variable, so the user knows which value to correct.
    await expect(start).rejects.toThrow('BARCODE_LOOKUP');
  });

  it('stops the start when OPEN_FACTS_URL is not a URL', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', 'open facts');

    // Act
    const start = startApp();

    // Assert
    // No spec gives the text of the message. The check needs only the name of
    // the variable, so the user knows which value to correct.
    await expect(start).rejects.toThrow('OPEN_FACTS_URL');
  });
});
