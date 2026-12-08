import type { components } from '@grocy-next/shared-grocy-api';

import { aStockEntry } from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import {
  knownBarcode,
  noConversions,
  productHandler,
  productUrl,
  unknownBarcode,
  userSettings,
} from '../testing/fake-grocy.ts';
import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

// A typed code has one form, so the code resolution makes one Grocy read.
const A_CODE = '4011';
const A_BARCODE = '7394376616037';
const A_PRODUCT_ID = 600;
const A_SUB_PRODUCT_ID = 601;
const DEFAULT_LOCATION = 101;
const CONSUME_LOCATION = 102;
const OTHER_LOCATION = 103;
const AN_INVENTORY_SCAN = {
  bookingType: 'inventory',
  code: A_BARCODE,
} as const;
const THE_PRODUCT = { id: A_PRODUCT_ID };

// The fake Grocy read of the stock entries of the product.
function stockEntries(rows: components['schemas']['StockEntry'][]) {
  return http.get(`${productUrl(A_PRODUCT_ID)}/entries`, () =>
    HttpResponse.json(rows),
  );
}

describe('PendingScansController create, Consume and Transfer', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  describe('the amount', () => {
    test('gives a Consume scan the product barcode amount', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, { amount: 3 }),
        userSettings(2, false),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The amount of a Consume scan is the product barcode
      // amount when the product barcode has one.
      expect(result.amount).toBe(3);
    });

    test('gives a Consume scan the Grocy default consume amount', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT),
        userSettings(2, false),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The amount of a Consume scan is the Grocy default
      // consume amount when the product barcode has no amount.
      expect(result.amount).toBe(2);
    });

    test('gives a Consume scan the quick consume amount when the Grocy setting says so', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, { ...THE_PRODUCT, quick_consume_amount: 5 }),
        userSettings(2, true),
        noConversions(),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. When the Grocy setting says so, the quick consume
      // amount of the product replaces the default consume amount.
      expect(result.amount).toBe(5);
    });

    test('gives a Transfer scan the product barcode amount', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT, { amount: 3 }));

      // Act
      const result = await app.controller.create(
        { bookingType: 'transfer', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The amount of a Transfer scan is the product barcode
      // amount when the product barcode has one.
      expect(result.amount).toBe(3);
    });

    test('gives a Transfer scan the amount one', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));

      // Act
      const result = await app.controller.create(
        { bookingType: 'transfer', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The amount of a Transfer scan is one when the product
      // barcode has no amount.
      expect(result.amount).toBe(1);
    });
  });

  describe('the fields of the body', () => {
    test('stores a Consume scan with `spoiled` off', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE), userSettings(2, false));

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A Consume pending scan has a `spoiled` field, off at
      // the scan.
      expect(result.spoiled).toBe(false);
    });

    test('stores the "to" location of a Transfer scan', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const result = await app.controller.create(
        {
          bookingType: 'transfer',
          code: A_CODE,
          toLocationId: OTHER_LOCATION,
        },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A Transfer pending scan also has a `toLocationId`
      // field.
      expect(result.toLocationId).toBe(OTHER_LOCATION);
    });

    test('stores an unknown code with no product and the Grocy default consume amount', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE), userSettings(2, false));

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. An unknown code goes through the same create call. The
      // amount is the Grocy default consume amount.
      expect(result).toMatchObject({
        amount: 2,
        code: A_CODE,
        productId: null,
      });
    });

    test('sets the stock entry of a stock entry Grocycode', async () => {
      // Arrange
      app.externalSystems.use(
        productHandler(A_PRODUCT_ID),
        stockEntries([aStockEntry({ stock_id: 'a-stock-id' })]),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'transfer', code: 'grcy:p:600:a-stock-id' },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A scan of a stock entry Grocycode sets the stock entry
      // on the row.
      expect(result.stockEntryId).toBe('a-stock-id');
    });
  });

  describe('the "from" location', () => {
    test.each([
      {
        bookingType: 'consume',
        entries: [
          aStockEntry({ location_id: OTHER_LOCATION }),
          aStockEntry({ id: 901, location_id: CONSUME_LOCATION }),
        ],
        expected: CONSUME_LOCATION,
        name: 'a Consume takes the default consume location when it has stock',
      },
      {
        bookingType: 'consume',
        entries: [
          aStockEntry({ location_id: OTHER_LOCATION }),
          aStockEntry({ id: 901, location_id: DEFAULT_LOCATION }),
        ],
        expected: OTHER_LOCATION,
        name: 'a Consume takes the first location with stock when the default consume location has none',
      },
      {
        bookingType: 'consume',
        entries: [],
        expected: CONSUME_LOCATION,
        name: 'a Consume takes the default consume location when the product has no stock',
      },
      {
        bookingType: 'consume',
        entries: [
          aStockEntry({
            location_id: OTHER_LOCATION,
            product_id: A_SUB_PRODUCT_ID,
          }),
        ],
        expected: OTHER_LOCATION,
        name: 'a Consume counts the stock of a sub-product',
      },
      {
        bookingType: 'transfer',
        entries: [
          aStockEntry({ location_id: OTHER_LOCATION }),
          aStockEntry({ id: 901, location_id: DEFAULT_LOCATION }),
        ],
        expected: DEFAULT_LOCATION,
        name: 'a Transfer takes the default location when it has stock',
      },
      {
        bookingType: 'transfer',
        entries: [aStockEntry({ location_id: OTHER_LOCATION })],
        expected: OTHER_LOCATION,
        name: 'a Transfer takes the first location with stock when the default location has none',
      },
      {
        bookingType: 'transfer',
        entries: [],
        expected: DEFAULT_LOCATION,
        name: 'a Transfer takes the default location when the product has no stock',
      },
    ] as const)('$name', async ({ bookingType, entries, expected }) => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, {
          ...THE_PRODUCT,
          default_consume_location_id: CONSUME_LOCATION,
          location_id: DEFAULT_LOCATION,
        }),
        userSettings(1, false),
        stockEntries([...entries]),
      );

      // Act
      const result = await app.controller.create(
        { bookingType, code: A_CODE },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The Grocy form has one default. When the default has
      // stock, the row takes the default. Else the row takes the first location
      // with stock. A Consume counts the stock of the sub-products too. When the
      // product has no stock, the row takes the default.
      expect(result.locationId).toBe(expected);
    });

    test('gives a Consume the default location when the product has no default consume location', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, {
          ...THE_PRODUCT,
          default_consume_location_id: null,
          location_id: DEFAULT_LOCATION,
        }),
        userSettings(1, false),
        stockEntries([]),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'consume', code: A_CODE },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The default of a Consume is the default consume
      // location when the product has one, else its default location.
      expect(result.locationId).toBe(DEFAULT_LOCATION);
    });

    test('keeps the location of the body', async () => {
      // Arrange
      // The test declares no read of the stock entries.
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));

      // Act
      const result = await app.controller.create(
        { bookingType: 'transfer', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The server sets the location when the scan screen
      // sends no "from" location.
      expect(result.locationId).toBe(OTHER_LOCATION);
    });
  });

  describe('a repeat scan', () => {
    test.each([
      { bookingType: 'consume' },
      { bookingType: 'transfer' },
    ] as const)(
      'adds the amount of a new row to an open $bookingType row with the same fields',
      async ({ bookingType }) => {
        // Arrange
        app.externalSystems.use(
          knownBarcode(A_CODE, THE_PRODUCT, { amount: 3 }),
          userSettings(1, false),
        );
        const open = await app.store({
          amount: 2,
          bookingType,
          code: A_CODE,
          locationId: OTHER_LOCATION,
        });

        // Act
        const result = await app.controller.create(
          { bookingType, code: A_CODE, locationId: OTHER_LOCATION },
          app.request,
          app.response,
        );

        // Assert
        // Source: ADR 0010. A repeat scan merges only into an unspoiled row with
        // the same locations and stock entry, and adds the amount of a new row
        // of the scan.
        expect(result).toMatchObject({ amount: 5, id: open.id });
      },
    );

    test('sets the status 200', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      await app.store({
        bookingType: 'transfer',
        code: A_CODE,
        locationId: OTHER_LOCATION,
      });

      // Act
      await app.controller.create(
        { bookingType: 'transfer', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88, the repeat rule. The create returns the row with
      // `200` in place of `201`.
      expect(app.response.statusCode).toBe(200);
    });

    test.each([
      {
        name: 'another "from" location',
        open: { locationId: DEFAULT_LOCATION },
      },
      {
        name: 'another "to" location',
        open: { locationId: OTHER_LOCATION, toLocationId: DEFAULT_LOCATION },
      },
      {
        name: 'a stock entry',
        open: { locationId: OTHER_LOCATION, stockEntryId: 'a-stock-id' },
      },
      {
        name: 'the spoiled flag',
        open: { locationId: OTHER_LOCATION, spoiled: true },
      },
    ])('creates a new row when the open row has $name', async ({ open }) => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const other = await app.store({
        bookingType: 'transfer',
        code: A_CODE,
        ...open,
      });

      // Act
      const result = await app.controller.create(
        { bookingType: 'transfer', code: A_CODE, locationId: OTHER_LOCATION },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A repeat scan merges only into an unspoiled row with
      // the same locations and stock entry.
      expect(result.id).not.toBe(other.id);
    });

    test('creates a new row for a spoiled scan', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE), userSettings(1, false));
      const other = await app.store({
        bookingType: 'consume',
        code: A_CODE,
        locationId: OTHER_LOCATION,
      });

      // Act
      const result = await app.controller.create(
        {
          bookingType: 'consume',
          code: A_CODE,
          locationId: OTHER_LOCATION,
          spoiled: true,
        },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A repeat scan merges only into an unspoiled row. A
      // spoiled scan is not one thing with an unspoiled row.
      expect(result.id).not.toBe(other.id);
    });
  });
});

describe('PendingScansController create, the repeat rule of an Inventory scan', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  test('returns the open row of the product with no change', async () => {
    // Arrange
    app.externalSystems.use(knownBarcode(A_BARCODE, THE_PRODUCT));
    const open = await app.store({
      amount: 5,
      bookingType: 'inventory',
      code: A_BARCODE,
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create(
      AN_INVENTORY_SCAN,
      app.request,
      app.response,
    );

    // Assert
    // Source: ADR 0010. A repeat Inventory scan of a product changes nothing
    // on its row.
    expect(result).toStrictEqual(open);
  });

  test('returns the open row of the product for another code of that product', async () => {
    // Arrange
    app.externalSystems.use(knownBarcode(A_BARCODE, THE_PRODUCT));
    const open = await app.store({
      bookingType: 'inventory',
      code: '4011',
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create(
      AN_INVENTORY_SCAN,
      app.request,
      app.response,
    );

    // Assert
    // Source: ADR 0010. One product has at most one open Inventory pending
    // scan.
    expect(result).toStrictEqual(open);
  });

  test('creates a new row when the open row of the product has no code', async () => {
    // Arrange
    app.externalSystems.use(knownBarcode(A_BARCODE, THE_PRODUCT));
    const other = await app.store({
      bookingType: 'inventory',
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create(
      AN_INVENTORY_SCAN,
      app.request,
      app.response,
    );

    // Assert
    // Source: issue #88. A row with no code is never a merge target.
    expect(result.id).not.toBe(other.id);
  });

  test('returns the open row with no change for a code with no product', async () => {
    // Arrange
    app.externalSystems.use(unknownBarcode(A_BARCODE));
    const open = await app.store({ bookingType: 'inventory', code: A_BARCODE });

    // Act
    const result = await app.controller.create(
      AN_INVENTORY_SCAN,
      app.request,
      app.response,
    );

    // Assert
    // Source: issue #88, the repeat rule. A row with the same `bookingType`
    // and code is the target. Inventory: change nothing and return the row.
    expect(result).toStrictEqual(open);
  });

  test('sets the status 200', async () => {
    // Arrange
    app.externalSystems.use(unknownBarcode(A_BARCODE));
    await app.store({ bookingType: 'inventory', code: A_BARCODE });

    // Act
    await app.controller.create(AN_INVENTORY_SCAN, app.request, app.response);

    // Assert
    // Source: issue #88, the repeat rule. The create returns the row with
    // `200` in place of `201`.
    expect(app.response.statusCode).toBe(200);
  });
});
