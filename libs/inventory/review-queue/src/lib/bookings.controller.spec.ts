import {
  aProduct,
  aProductDetailsResponse,
  aResolvedConversion,
  aStockLogEntry,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import { useBookingsTestApp } from '../testing/bookings-test-app.ts';
import {
  grocyFailure,
  grocyRefusal,
  inventoryHandler,
  noConversions,
  productHandler,
  productUrl,
  purchaseHandler,
  resolvedConversions,
} from '../testing/fake-grocy.ts';

const A_PRODUCT_ID = 600;
const PIECE_ID = 400;
const PACK_ID = 401;
const PURCHASE_URL = `${productUrl(A_PRODUCT_ID)}/add`;
const INVENTORY_URL = `${productUrl(A_PRODUCT_ID)}/inventory`;
const GROCY_UNAVAILABLE = {
  problem: { type: '/problems/grocy-unavailable' },
};
const NO_AMOUNT = { problem: { type: '/problems/no-amount' } };

// A product with the stock unit piece and the purchase unit pack.
const PACK_PRODUCT = { qu_id_purchase: PACK_ID, qu_id_stock: PIECE_ID };

// The resolved conversion of the pack product: one pack is 6 pieces.
const SIX_PIECES_A_PACK = resolvedConversions([
  aResolvedConversion({ factor: 6, from_qu_id: PACK_ID, to_qu_id: PIECE_ID }),
]);

// The fake Grocy booking at the address that the test gives. It puts each body
// that Grocy gets in the list of the test and answers with the stock log rows.
function recordedBooking(url: string, bodies: unknown[]) {
  return http.post(url, async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json([aStockLogEntry()]);
  });
}

// The fake Grocy read of the product with its own stock in the stock unit.
function productWithStock(stockAmount: number) {
  return http.get(productUrl(A_PRODUCT_ID), () => {
    return HttpResponse.json(
      aProductDetailsResponse({
        product: aProduct({ id: A_PRODUCT_ID }),
        stock_amount: stockAmount,
      }),
    );
  });
}

describe('BookingsController create, the rules of every booking type', () => {
  const app = useBookingsTestApp();

  test.each(['purchase', 'inventory', 'consume', 'transfer'] as const)(
    'throws the no-product problem when a %s pending scan has no product',
    async (bookingType) => {
      // Arrange
      // The test declares no Grocy call, so a call fails the test.
      const row = await app.store({ amount: 1, bookingType, productId: null });

      // Act
      const call = app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010 and issue #99. The accept of a pending scan with no
      // product is refused with `/problems/no-product`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/no-product' },
      });
    },
  );

  test('removes the pending scan and returns the booking that Grocy stored', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      purchaseHandler(A_PRODUCT_ID, [
        aStockLogEntry({
          amount: 2,
          best_before_date: '2026-02-01',
          id: 701,
          location_id: 101,
          note: 'A note',
          price: 1.5,
          purchased_date: '2026-01-01',
          shopping_location_id: 201,
          transaction_id: '1001',
          transaction_type: 'purchase',
        }),
      ]),
    );
    const row = await app.store({ amount: 2, productId: A_PRODUCT_ID });

    // Act
    const result = await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0014 and issue #99. The response is the booking with the
    // Grocy stock log rows of the transaction mapped to Next API fields.
    expect(result).toStrictEqual({
      bookingType: 'purchase',
      bookings: [
        {
          amount: 2,
          dueDate: '2026-02-01',
          id: 701,
          locationId: 101,
          note: 'A note',
          price: 1.5,
          purchasedDate: '2026-01-01',
          spoiled: false,
          stockEntryId: null,
          storeId: 201,
          transactionType: 'purchase',
        },
      ],
      pendingScanId: row.id,
      productId: A_PRODUCT_ID,
      transactionId: '1001',
    });
    // Source: ADR 0010 and issue #99. On success the row is deleted. No
    // operation of the bookings controller reads a pending scan, so this test
    // reads the table.
    await expect(app.pendingScans.findOneBy({ id: row.id })).resolves.toBe(
      null,
    );
  });

  test('keeps the pending scan with the Grocy message when Grocy refuses the booking', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      http.post(PURCHASE_URL, () => grocyRefusal('The location is not valid.')),
    );
    const row = await app.store({ amount: 1, productId: A_PRODUCT_ID });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0014 and issue #99. On a Grocy 400 the response is
    // `/problems/grocy-refused` with the `grocy` field.
    await expect(call).rejects.toMatchObject({
      problem: {
        grocy: { message: 'The location is not valid.', status: 400 },
        type: '/problems/grocy-refused',
      },
    });
    // Source: ADR 0010 and issue #99. On a Grocy 400 the row stays, and
    // `error` gets the Grocy message. No operation of the bookings controller
    // reads a pending scan, so this test reads the table.
    await expect(
      app.pendingScans.findOneBy({ id: row.id }),
    ).resolves.toMatchObject({ error: 'The location is not valid.' });
  });

  test('keeps the pending scan with no message when Grocy answers 500 to the booking', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      http.post(PURCHASE_URL, grocyFailure),
    );
    const row = await app.store({ amount: 1, productId: A_PRODUCT_ID });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0014 and issue #99. On a Grocy 500 the response is
    // `/problems/grocy-unavailable`.
    await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
    // Source: issue #99. On a Grocy 500 the row stays with no error. No
    // operation of the bookings controller reads a pending scan, so this test
    // reads the table.
    await expect(app.pendingScans.findOneBy({ id: row.id })).resolves.toEqual(
      row,
    );
  });

  test('throws the grocy-unavailable problem when Grocy answers 500 to the product read', async () => {
    // Arrange
    app.externalSystems.use(http.get(productUrl(A_PRODUCT_ID), grocyFailure));
    const row = await app.store({ amount: 1, productId: A_PRODUCT_ID });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0014 and issue #99. When Grocy answers 500, the problem
    // type is `/problems/grocy-unavailable`.
    await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
  });
});

describe('BookingsController create, a Purchase', () => {
  const app = useBookingsTestApp();

  test.each([0, -1])(
    'throws the no-amount problem when the amount is %d',
    async (amount) => {
      // Arrange
      // The test declares no Grocy call, so a call fails the test.
      const row = await app.store({ amount, productId: A_PRODUCT_ID });

      // Act
      const call = app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: issue #99. A Purchase amount of zero or less is
      // `/problems/no-amount`.
      await expect(call).rejects.toMatchObject(NO_AMOUNT);
    },
  );

  test.each([
    { name: 'the pack unit', quantityUnitId: PACK_ID },
    { name: 'no unit, which is the purchase unit', quantityUnitId: null },
  ])(
    'books 2 packs as 12 pieces when the pending scan has $name',
    async ({ quantityUnitId }) => {
      // Arrange
      const bodies: unknown[] = [];
      app.externalSystems.use(
        productHandler(A_PRODUCT_ID, PACK_PRODUCT),
        SIX_PIECES_A_PACK,
        recordedBooking(PURCHASE_URL, bodies),
      );
      const row = await app.store({
        amount: 2,
        productId: A_PRODUCT_ID,
        quantityUnitId,
      });

      // Act
      await app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010 and issue #99. The server converts the amount to the
      // stock unit with the resolved conversions of the product. The empty
      // unit is the purchase unit. 2 packs of 6 pieces are 12 pieces.
      expect(bodies).toMatchObject([{ amount: 12 }]);
    },
  );

  test('books the amount as it is when the pending scan has the stock unit', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, PACK_PRODUCT),
      SIX_PIECES_A_PACK,
      recordedBooking(PURCHASE_URL, bodies),
    );
    const row = await app.store({
      amount: 2,
      productId: A_PRODUCT_ID,
      quantityUnitId: PIECE_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0010 and issue #99. The amount is in the scanned unit. 2
    // pieces are 2 pieces.
    expect(bodies).toMatchObject([{ amount: 2 }]);
  });

  test('books a unit price of 3 for a pack of 6 pieces as 0.5 per piece', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, PACK_PRODUCT),
      SIX_PIECES_A_PACK,
      recordedBooking(PURCHASE_URL, bodies),
    );
    const row = await app.store({
      amount: 2,
      price: 3,
      priceType: 'unit',
      productId: A_PRODUCT_ID,
      quantityUnitId: PACK_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0010 and issue #99. A `unit` price divides by the factor of
    // the scanned unit: 3 divided by 6 is 0.5.
    expect(bodies).toMatchObject([{ price: 0.5 }]);
  });

  test('books a total price of 6 for 2 packs of 6 pieces as 0.5 per piece', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, PACK_PRODUCT),
      SIX_PIECES_A_PACK,
      recordedBooking(PURCHASE_URL, bodies),
    );
    const row = await app.store({
      amount: 2,
      price: 6,
      priceType: 'total',
      productId: A_PRODUCT_ID,
      quantityUnitId: PACK_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0010 and issue #99. A `total` price divides by the stock
    // amount: 6 divided by 12 pieces is 0.5.
    expect(bodies).toMatchObject([{ price: 0.5 }]);
  });

  test('sends the due date, the location, the store, and the note to Grocy', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      recordedBooking(PURCHASE_URL, bodies),
    );
    const row = await app.store({
      amount: 1,
      dueDate: '2026-02-01',
      locationId: 101,
      note: 'A note',
      productId: A_PRODUCT_ID,
      storeId: 201,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #99. The Grocy purchase gets the due date, the location,
    // the store, and the note when set.
    expect(bodies).toMatchObject([
      {
        best_before_date: '2026-02-01',
        location_id: 101,
        note: 'A note',
        shopping_location_id: 201,
      },
    ]);
  });
});

describe('BookingsController create, an Inventory', () => {
  const app = useBookingsTestApp();

  test('throws the no-amount problem when the pending scan has no count', async () => {
    // Arrange
    // The test declares no Grocy call, so a call fails the test.
    const row = await app.store({
      amount: null,
      bookingType: 'inventory',
      productId: A_PRODUCT_ID,
    });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0010 and issue #102. The accept of an Inventory pending
    // scan with no amount is refused with `/problems/no-amount`.
    await expect(call).rejects.toMatchObject(NO_AMOUNT);
  });

  test('removes the pending scan with no Grocy booking when the count equals the stock', async () => {
    // Arrange
    // The test declares no Grocy inventory, so an inventory call fails the
    // test.
    app.externalSystems.use(productWithStock(3));
    const row = await app.store({
      amount: 3,
      bookingType: 'inventory',
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0010 and issue #102. A count equal to the stock calls no
    // Grocy and returns the booking with `transactionId` `null` and an empty
    // list.
    expect(result).toStrictEqual({
      bookingType: 'inventory',
      bookings: [],
      pendingScanId: row.id,
      productId: A_PRODUCT_ID,
      transactionId: null,
    });
    // Source: ADR 0010 and issue #102. The accept removes the row. No
    // operation of the bookings controller reads a pending scan, so this test
    // reads the table.
    await expect(app.pendingScans.findOneBy({ id: row.id })).resolves.toBe(
      null,
    );
  });

  test.each([
    { amount: 6, name: 'an increase' },
    { amount: 1, name: 'a decrease' },
  ])(
    'books the count as the new amount in Grocy on $name',
    async ({ amount }) => {
      // Arrange
      const bodies: unknown[] = [];
      app.externalSystems.use(
        productWithStock(4),
        recordedBooking(INVENTORY_URL, bodies),
      );
      const row = await app.store({
        amount,
        bookingType: 'inventory',
        productId: A_PRODUCT_ID,
      });

      // Act
      await app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010 and issue #102. Any other count calls the Grocy
      // inventory with the new amount.
      expect(bodies).toMatchObject([{ new_amount: amount }]);
    },
  );

  test('removes the pending scan and returns the booking of the inventory', async () => {
    // Arrange
    app.externalSystems.use(
      productWithStock(4),
      inventoryHandler(A_PRODUCT_ID, [
        aStockLogEntry({
          amount: 2,
          id: 702,
          transaction_id: '1002',
          transaction_type: 'inventory-correction',
        }),
      ]),
    );
    const row = await app.store({
      amount: 6,
      bookingType: 'inventory',
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #102. The success path follows the Purchase accept: the
    // response is the booking with the Grocy stock log rows.
    expect(result).toMatchObject({
      bookings: [
        { amount: 2, id: 702, transactionType: 'inventory-correction' },
      ],
      bookingType: 'inventory',
      transactionId: '1002',
    });
    // Source: issue #102 and issue #99. On success the row is deleted. No
    // operation of the bookings controller reads a pending scan, so this test
    // reads the table.
    await expect(app.pendingScans.findOneBy({ id: row.id })).resolves.toBe(
      null,
    );
  });

  test('throws the grocy-unavailable problem when Grocy answers 500 to the inventory', async () => {
    // Arrange
    app.externalSystems.use(
      productWithStock(4),
      http.post(INVENTORY_URL, grocyFailure),
    );
    const row = await app.store({
      amount: 6,
      bookingType: 'inventory',
      productId: A_PRODUCT_ID,
    });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0014 and issue #102. The Grocy 500 path follows the
    // Purchase accept: the response is `/problems/grocy-unavailable`.
    await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
  });
});
