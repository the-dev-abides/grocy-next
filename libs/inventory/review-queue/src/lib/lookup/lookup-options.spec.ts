import { readLookupOptions } from './lookup-options.ts';

describe('the lookup options', () => {
  it('turns the lookup on and reads Open Food Facts when neither variable is set', () => {
    // Arrange
    const variables = {};

    // Act
    const options = readLookupOptions(variables);

    // Assert
    expect(options).toStrictEqual({
      isOn: true,
      openFactsUrl: 'https://world.openfoodfacts.org',
    });
  });

  it.each([
    { isOn: true, value: 'on' },
    { isOn: false, value: 'off' },
  ])(
    'turns the lookup $value when BARCODE_LOOKUP is $value',
    ({ isOn, value }) => {
      // Arrange
      const variables = { BARCODE_LOOKUP: value };

      // Act
      const options = readLookupOptions(variables);

      // Assert
      expect(options.isOn).toBe(isOn);
    },
  );

  it('rejects a BARCODE_LOOKUP that is not on or off', () => {
    // Arrange
    const variables = { BARCODE_LOOKUP: 'yes' };

    // Act
    const read = () => readLookupOptions(variables);

    // Assert
    // The message names the variable. No spec defines the full text.
    expect(read).toThrow('BARCODE_LOOKUP');
  });

  it('reads the Open Facts base URL from OPEN_FACTS_URL', () => {
    // Arrange
    const variables = { OPEN_FACTS_URL: 'http://localhost:18083' };

    // Act
    const options = readLookupOptions(variables);

    // Assert
    expect(options.openFactsUrl).toBe('http://localhost:18083');
  });

  it('rejects an OPEN_FACTS_URL that is not a URL', () => {
    // Arrange
    const variables = { OPEN_FACTS_URL: 'open facts' };

    // Act
    const read = () => readLookupOptions(variables);

    // Assert
    // The message names the variable. No spec defines the full text.
    expect(read).toThrow('OPEN_FACTS_URL');
  });
});
