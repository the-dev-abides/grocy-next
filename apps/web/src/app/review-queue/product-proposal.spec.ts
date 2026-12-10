import type { QuantityUnitConversion } from '../api/next-api';
import type { Named } from './named-unit';

import { aLookupResult, aPendingScan } from '../../testing/next-api-rows';
import { proposeFactor, proposeProduct } from './product-proposal';

// The household quantity units of the tests. A quantity unit uses the ids 400
// to 499, as ADR 0015 decided.
const GRAM: Named = { id: 401, name: 'Gram' };
const KILOGRAM: Named = { id: 402, name: 'Kilogram' };
const OUNCE: Named = { id: 403, name: 'Ounce' };
const BAG: Named = { id: 404, name: 'Bag' };
const JAR: Named = { id: 405, name: 'Jar' };
const PACK: Named = { id: 406, name: 'Pack' };
const BOTTLE: Named = { id: 407, name: 'Bottle' };

describe('proposeProduct', () => {
  test('a row with a write-in name gets the write-in name', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({ name: 'Peanut butter' }),
      writeInName: 'Home-made jam',
    });

    // Act
    const proposal = proposeProduct(scan, [], []);

    // Assert
    // Source: issue #101. The form takes the write-in name as the product name
    // when the row has one.
    expect(proposal.name).toBe('Home-made jam');
  });

  test('a row with no write-in name gets the lookup name', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({ name: 'Peanut butter' }),
    });

    // Act
    const proposal = proposeProduct(scan, [], []);

    // Assert
    // Source: issue #101 and ADR 0011. The form proposes the name from the
    // lookup.
    expect(proposal.name).toBe('Peanut butter');
  });

  test('the description holds the brand and the quantity text', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({ brand: 'Acme', quantityText: '500 g' }),
    });

    // Act
    const proposal = proposeProduct(scan, [], []);

    // Assert
    // Source: issue #88 user story 52 and ADR 0011. The description holds the
    // brand and the label quantity text.
    expect(proposal.description).toContain('Acme');
    expect(proposal.description).toContain('500 g');
  });

  test('a unit that matches the net quantity by name comes before a unit with a conversion', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({
        netQuantity: 4450,
        netQuantityUnit: 'g',
        quantityText: '4.45kg',
      }),
    });
    const conversions: QuantityUnitConversion[] = [
      {
        factor: 28.3495,
        fromQuantityUnitId: OUNCE.id,
        toQuantityUnitId: GRAM.id,
      },
    ];

    // Act
    const proposal = proposeProduct(
      scan,
      [OUNCE, KILOGRAM, GRAM],
      conversions,
    );

    // Assert
    // Source: issue #131. A household with gram, kilogram, ounce, and an
    // ounce-to-gram conversion gets gram as the stock unit.
    expect(proposal.stockUnitId).toBe(401);
  });

  test('a lookup with no net quantity proposes no units', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({ quantityText: '1 jar' }),
    });

    // Act
    const proposal = proposeProduct(scan, [GRAM, JAR], []);

    // Assert
    // Source: ADR 0011. When the lookup has no net quantity, the form proposes
    // no units.
    expect(proposal.stockUnitId).toBeNull();
    expect(proposal.purchaseUnitId).toBeNull();
  });

  test('a household with no unit that matches the net quantity gets no units', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({
        netQuantity: 500,
        netQuantityUnit: 'g',
        quantityText: '1 jar',
      }),
    });

    // Act
    const proposal = proposeProduct(scan, [JAR, PACK], []);

    // Assert
    // Source: ADR 0011 and issue #101. When the stock unit has no match, the
    // form proposes no units.
    expect(proposal.stockUnitId).toBeNull();
    expect(proposal.purchaseUnitId).toBeNull();
  });

  test('a package word in the label text gives the purchase unit of that package', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({
        netQuantity: 1000,
        netQuantityUnit: 'ml',
        packageShapes: ['en:bag'],
        quantityText: '2 bottles of 500 ml',
      }),
    });

    // Act
    const proposal = proposeProduct(
      scan,
      [{ id: 408, name: 'Millilitre' }, BAG, BOTTLE, PACK],
      [],
    );

    // Assert
    // Source: issue #131 and ADR 0011. The purchase unit proposal uses the
    // package word of the label quantity text before the package shape.
    expect(proposal.purchaseUnitId).toBe(407);
  });

  test('a label text with no package word gives the purchase unit of the package shape', () => {
    // Arrange
    const scan = aPendingScan({
      lookupResult: aLookupResult({
        netQuantity: 4450,
        netQuantityUnit: 'g',
        packageShapes: ['en:bag'],
        quantityText: '4.45kg',
      }),
    });

    // Act
    const proposal = proposeProduct(scan, [GRAM, BAG, PACK], []);

    // Assert
    // Source: issue #131. When the label quantity text names no package, a bag
    // shape gives the bag unit when the household has one.
    expect(proposal.purchaseUnitId).toBe(404);
  });
});

describe('proposeFactor', () => {
  test('the factor is the net quantity in the stock unit divided by the net quantity in the purchase unit', () => {
    // Arrange
    const lookup = aLookupResult({ netQuantity: 2000, netQuantityUnit: 'g' });

    // Act
    const factor = proposeFactor(
      lookup,
      { purchaseUnitId: KILOGRAM.id, stockUnitId: GRAM.id },
      [GRAM, KILOGRAM],
      [],
    );

    // Assert
    // Source: issue #131 and ADR 0011. 2000 g is 2000 in gram and 2 in
    // kilogram, so the factor is 2000 / 2.
    expect(factor).toBe(1000);
  });

  test('a package purchase unit holds the whole net quantity', () => {
    // Arrange
    const lookup = aLookupResult({ netQuantity: 4450, netQuantityUnit: 'g' });

    // Act
    const factor = proposeFactor(
      lookup,
      { purchaseUnitId: BAG.id, stockUnitId: GRAM.id },
      [GRAM, BAG],
      [],
    );

    // Assert
    // Source: ADR 0011, amended by issue #131. A purchase unit that does not
    // measure the net quantity is a package that holds the whole net quantity.
    expect(factor).toBe(4450);
  });

  test('a stock unit with a conversion to gram takes the converted net quantity', () => {
    // Arrange
    const lookup = aLookupResult({ netQuantity: 1000, netQuantityUnit: 'g' });
    const conversions: QuantityUnitConversion[] = [
      { factor: 500, fromQuantityUnitId: BAG.id, toQuantityUnitId: GRAM.id },
    ];

    // Act
    const factor = proposeFactor(
      lookup,
      { purchaseUnitId: PACK.id, stockUnitId: BAG.id },
      [GRAM, BAG, PACK],
      conversions,
    );

    // Assert
    // Source: issue #110. Bag = 500 g and a net quantity of 1 kg give 2 Bag.
    // One pack holds the whole net quantity, so the factor is 2.
    expect(factor).toBe(2);
  });

  test('a conversion from gram to the stock unit takes the converted net quantity', () => {
    // Arrange
    const lookup = aLookupResult({ netQuantity: 1000, netQuantityUnit: 'g' });
    const conversions: QuantityUnitConversion[] = [
      { factor: 0.002, fromQuantityUnitId: GRAM.id, toQuantityUnitId: BAG.id },
    ];

    // Act
    const factor = proposeFactor(
      lookup,
      { purchaseUnitId: PACK.id, stockUnitId: BAG.id },
      [GRAM, BAG, PACK],
      conversions,
    );

    // Assert
    // Source: issue #110. The proposal uses a household conversion in each
    // direction. 1 g = 0.002 Bag and 1 kg give 2 Bag.
    expect(factor).toBe(2);
  });

  test('a lookup with no net quantity gives no factor', () => {
    // Arrange
    const lookup = aLookupResult({ quantityText: '1 jar' });

    // Act
    const factor = proposeFactor(
      lookup,
      { purchaseUnitId: JAR.id, stockUnitId: GRAM.id },
      [GRAM, JAR],
      [],
    );

    // Assert
    // Source: issue #131. When the net quantity gives no value, the factor
    // field is empty and the user must type a factor.
    expect(factor).toBeNull();
  });
});
