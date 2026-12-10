import {
  aPendingScan,
  aProduct,
  aStockEntry,
  aSubProductStockEntry,
} from '../../testing/next-api-rows';
import { entriesAfter, planOn } from './stock-plan';

// The ids of two locations of the household.
const FRIDGE = 100;
const PANTRY = 101;

const UNIT = 'Piece';

describe('planOn', () => {
  test('the stock entries at the default consume location come first', () => {
    // Arrange
    const product = aProduct({ consumeLocationId: FRIDGE });
    const entries = [
      aStockEntry({
        dueDate: '2026-01-01',
        id: 900,
        locationId: PANTRY,
        open: true,
        stockId: 'pantry',
      }),
      aStockEntry({
        dueDate: '2026-02-01',
        id: 901,
        locationId: FRIDGE,
        stockId: 'fridge',
      }),
    ];
    const row = aPendingScan({ amount: 2, bookingType: 'consume' });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140 and issue #147. The Grocy consume order puts the
    // stock entries at the default consume location first.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual([
      'fridge',
      'pantry',
    ]);
  });

  test('the opened stock entries come before an earlier due date', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({
        dueDate: '2026-01-01',
        id: 900,
        locationId: FRIDGE,
        stockId: 'sealed',
      }),
      aStockEntry({
        dueDate: '2026-02-01',
        id: 901,
        locationId: FRIDGE,
        open: true,
        stockId: 'opened',
      }),
    ];
    const row = aPendingScan({
      amount: 2,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140 and issue #147. After the location, the Grocy
    // consume order puts the opened stock entries first.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual([
      'opened',
      'sealed',
    ]);
  });

  test('the earliest due date comes before the earliest purchase date', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({
        dueDate: '2026-03-01',
        id: 900,
        locationId: FRIDGE,
        purchasedDate: '2025-12-01',
        stockId: 'later-due',
      }),
      aStockEntry({
        dueDate: '2026-02-01',
        id: 901,
        locationId: FRIDGE,
        purchasedDate: '2025-12-15',
        stockId: 'earlier-due',
      }),
    ];
    const row = aPendingScan({
      amount: 2,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140 and issue #147. The Grocy consume order then puts
    // the earliest due date first.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual([
      'earlier-due',
      'later-due',
    ]);
  });

  test('with the same due date, the earliest purchase date comes first', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({
        dueDate: '2026-02-01',
        id: 900,
        locationId: FRIDGE,
        purchasedDate: '2025-12-15',
        stockId: 'later-bought',
      }),
      aStockEntry({
        dueDate: '2026-02-01',
        id: 901,
        locationId: FRIDGE,
        purchasedDate: '2025-12-01',
        stockId: 'earlier-bought',
      }),
    ];
    const row = aPendingScan({
      amount: 2,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140 and issue #147. The Grocy consume order then puts
    // the earliest purchase date first.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual([
      'earlier-bought',
      'later-bought',
    ]);
  });

  test('a row takes only the stock entries at its "from" location', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({ amount: 5, id: 900, locationId: FRIDGE, stockId: 'f' }),
      aStockEntry({ amount: 2, id: 901, locationId: PANTRY, stockId: 'p' }),
    ];
    const row = aPendingScan({
      amount: 3,
      bookingType: 'consume',
      locationId: PANTRY,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140. The accept can take the stock at the "from"
    // location only.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual(['p']);
    // Source: issue #140. The amount above that stock is missing.
    expect(plan?.missing).toBe(1);
  });

  test('a row that names a stock entry takes only that stock entry', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({
        dueDate: '2026-01-01',
        id: 900,
        locationId: FRIDGE,
        stockId: 'first',
      }),
      aStockEntry({
        dueDate: '2026-02-01',
        id: 901,
        locationId: FRIDGE,
        stockId: 'scanned',
      }),
    ];
    const row = aPendingScan({
      amount: 2,
      bookingType: 'consume',
      locationId: FRIDGE,
      stockEntryId: 'scanned',
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140, story 60, and ADR 0010. The accept takes the named
    // stock entry only.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual(['scanned']);
  });

  test('a Consume of a parent product takes the stock entries of its sub-products', () => {
    // Arrange
    const product = aProduct({
      subProductStockEntries: [
        aSubProductStockEntry({ locationId: FRIDGE, stockId: 'sub' }),
      ],
    });
    const row = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, product.subProductStockEntries, UNIT);

    // Assert
    // Source: issue #140, story 56. A Consume of a parent product takes the
    // stock of its sub-products, as the Grocy consume form does.
    expect(plan?.lines.map((line) => line.entry.stockId)).toEqual(['sub']);
  });

  test('a Transfer of a parent product does not take the stock entries of its sub-products', () => {
    // Arrange
    const product = aProduct({
      subProductStockEntries: [
        aSubProductStockEntry({ locationId: FRIDGE, stockId: 'sub' }),
      ],
    });
    const row = aPendingScan({
      amount: 1,
      bookingType: 'transfer',
      locationId: FRIDGE,
      toLocationId: PANTRY,
    });

    // Act
    const plan = planOn(row, product, product.subProductStockEntries, UNIT);

    // Assert
    // Source: issue #140 and ADR 0010. Grocy transfers the own stock entries
    // of the product only.
    expect(plan?.lines).toEqual([]);
  });

  test('a Consume of a whole stock entry opens nothing', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 1, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140, story 50, and ADR 0017. A stock entry that the
    // consume takes fully gets no open.
    expect(plan?.lines).toMatchObject([
      { amount: 1, kind: 'whole', opensRest: false },
    ]);
  });

  test('a Consume of part of a sealed stock entry opens the rest', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 3, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140, story 49, and ADR 0017. A consume that leaves a
    // sealed stock entry partly in stock opens the rest.
    expect(plan?.lines).toMatchObject([
      { amount: 1, kind: 'part', opensRest: true },
    ]);
  });

  test('a Consume of part of an opened stock entry takes from the opened pack', () => {
    // Arrange
    const product = aProduct();
    const entries = [
      aStockEntry({ amount: 3, locationId: FRIDGE, open: true }),
    ];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #147. The stock entry lines cover an opened pack. The
    // pack is open, so nothing opens.
    expect(plan?.lines).toMatchObject([
      { amount: 1, kind: 'opened', opensRest: false },
    ]);
  });

  test('a Consume of part of a product that cannot be opened opens nothing', () => {
    // Arrange
    const product = aProduct({ canBeOpened: false });
    const entries = [aStockEntry({ amount: 3, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140, story 51, and ADR 0017. A product with "cannot be
    // opened" gets no open.
    expect(plan?.lines).toMatchObject([{ amount: 1, opensRest: false }]);
  });

  test('a Consume of part of a tare weight product takes the gross weight and opens nothing', () => {
    // Arrange
    const product = aProduct({ tareWeight: 100 });
    const entries = [aStockEntry({ amount: 500, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 400,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140, stories 51 and 57, and ADR 0017. The amount is the
    // gross weight, so Grocy takes 500 + 100 - 400. A tare weight product
    // gets no open.
    expect(plan?.lines).toMatchObject([{ amount: 200, opensRest: false }]);
  });

  test('a Transfer of part of a stock entry splits it', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 3, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'transfer',
      locationId: FRIDGE,
      toLocationId: PANTRY,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140 and issue #147. A Transfer of a part splits the
    // stock entry, and a Transfer opens nothing.
    expect(plan?.lines).toMatchObject([
      { amount: 1, kind: 'split', opensRest: false },
    ]);
  });

  test('the amount above the stock is missing', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 2, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 5,
      bookingType: 'consume',
      locationId: FRIDGE,
    });

    // Act
    const plan = planOn(row, product, entries, UNIT);

    // Assert
    // Source: issue #140. `missing` is the amount above the stock.
    expect(plan?.missing).toBe(3);
  });
});

describe('entriesAfter', () => {
  test('a Transfer of part of a stock entry moves that part to the "to" location', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 3, locationId: FRIDGE })];
    const row = aPendingScan({
      amount: 1,
      bookingType: 'transfer',
      locationId: FRIDGE,
      toLocationId: PANTRY,
    });
    const plan = planOn(row, product, entries, UNIT);
    if (plan === null) {
      throw new Error('The Transfer row has no plan.');
    }

    // Act
    const after = entriesAfter(row, plan, entries);

    // Assert
    // Source: issue #140 and issue #147. Grocy splits the stock entry. The
    // part moves to the "to" location, and the rest stays.
    expect(
      after.map(({ amount, locationId }) => ({ amount, locationId })),
    ).toEqual([
      { amount: 1, locationId: PANTRY },
      { amount: 2, locationId: FRIDGE },
    ]);
  });

  test('a later row sees the stock after an earlier row', () => {
    // Arrange
    const product = aProduct();
    const entries = [aStockEntry({ amount: 3, locationId: FRIDGE })];
    const earlier = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      id: 700,
      locationId: FRIDGE,
    });
    const later = aPendingScan({
      amount: 1,
      bookingType: 'consume',
      id: 701,
      locationId: FRIDGE,
    });
    const earlierPlan = planOn(earlier, product, entries, UNIT);
    if (earlierPlan === null) {
      throw new Error('The earlier row has no plan.');
    }

    // Act
    const plan = planOn(
      later,
      product,
      entriesAfter(earlier, earlierPlan, entries),
      UNIT,
    );

    // Assert
    // Source: issue #140, story 36, and issue #147. The earlier row opened
    // the pack, so the later row takes 1 of the 2 left in the opened pack.
    expect(plan?.lines).toMatchObject([
      { amount: 1, entry: { amount: 2, open: true }, kind: 'opened' },
    ]);
  });
});
