import {
  aResolvedConversion,
  aStockEntry,
  aStockLogEntry,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import { useBookingsTestApp } from '../testing/bookings-test-app.ts';
import {
  grocyFailure,
  noConversions,
  productHandler,
  productUrl,
  recordBookingBodies,
  resolvedConversions,
  stockEntriesHandler,
} from '../testing/fake-grocy.ts';

const A_PRODUCT_ID = 600;
const PIECE_ID = 400;
const PACK_ID = 401;
const CONSUME_URL = `${productUrl(A_PRODUCT_ID)}/consume`;
const OPEN_URL = `${productUrl(A_PRODUCT_ID)}/open`;
const TRANSFER_URL = `${productUrl(A_PRODUCT_ID)}/transfer`;
const FROM_LOCATION = 101;
const OTHER_LOCATION = 102;
// The Grocy `stock_id` text of the stock entry of a test.
const A_STOCK_ID = 'a-stock-id';

// A product with the stock unit piece and the consume unit pack.
const PACK_PRODUCT = { qu_id_consume: PACK_ID, qu_id_stock: PIECE_ID };

// The resolved conversion of the pack product: one pack is 6 pieces.
const SIX_PIECES_A_PACK = resolvedConversions([
  aResolvedConversion({ factor: 6, from_qu_id: PACK_ID, to_qu_id: PIECE_ID }),
]);

// The fake Grocy consume. It puts each body that Grocy gets in the list of the
// test and answers with one stock log row of the stock entry of the test. A
// consume row has a negative amount.
function recordedConsume(bodies: unknown[], amount: number) {
  return http.post(CONSUME_URL, async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json([
      aStockLogEntry({
        amount,
        stock_id: A_STOCK_ID,
        transaction_type: 'consume',
      }),
    ]);
  });
}

describe('BookingsController create, a Consume', () => {
  const app = useBookingsTestApp();

  test.each([
    { name: 'the pack unit', quantityUnitId: PACK_ID },
    { name: 'no unit, which is the consume unit', quantityUnitId: null },
  ])(
    'consumes 2 packs as 12 pieces when the pending scan has $name',
    async ({ quantityUnitId }) => {
      // Arrange
      const bodies: unknown[] = [];
      app.externalSystems.use(
        productHandler(A_PRODUCT_ID, {
          ...PACK_PRODUCT,
          qu_id_consume: PACK_ID,
        }),
        SIX_PIECES_A_PACK,
        stockEntriesHandler(A_PRODUCT_ID, [
          aStockEntry({ amount: 12, location_id: FROM_LOCATION }),
        ]),
        recordedConsume(bodies, -12),
      );
      const row = await app.store({
        amount: 2,
        bookingType: 'consume',
        locationId: FROM_LOCATION,
        productId: A_PRODUCT_ID,
        quantityUnitId,
      });

      // Act
      await app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: issue #140. The server converts the amount to the stock unit
      // with the resolved conversions of the product. The empty unit is the
      // consume unit on a Consume. 2 packs of 6 pieces are 12 pieces.
      expect(bodies).toMatchObject([{ amount: 12 }]);
    },
  );

  test('throws the above-stock problem with no Grocy consume when the amount is above the stock at the "from" location', async () => {
    // Arrange
    // The test declares no Grocy consume, so a consume call fails the test.
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      stockEntriesHandler(A_PRODUCT_ID, [
        aStockEntry({ amount: 1, location_id: FROM_LOCATION }),
        aStockEntry({ amount: 5, id: 901, location_id: OTHER_LOCATION }),
      ]),
    );
    const row = await app.store({
      amount: 2,
      bookingType: 'consume',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
    });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #140. The server refuses an amount above the stock at the
    // "from" location and makes no Grocy call.
    await expect(call).rejects.toMatchObject({
      problem: { type: '/problems/above-stock' },
    });
  });

  test('sends the amount, the "from" location, the spoiled flag, and the stock entry to Grocy', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      stockEntriesHandler(A_PRODUCT_ID, [
        aStockEntry({ amount: 1, location_id: FROM_LOCATION }),
      ]),
      recordedConsume(bodies, -1),
    );
    const row = await app.store({
      amount: 1,
      bookingType: 'consume',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
      spoiled: true,
      stockEntryId: A_STOCK_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #140, issue #146, and issue #147. The server calls the
    // Grocy consume with the amount, the "from" location, `spoiled`, and the
    // stock entry when the row has one.
    expect(bodies).toMatchObject([
      {
        amount: 1,
        location_id: FROM_LOCATION,
        spoiled: true,
        stock_entry_id: A_STOCK_ID,
      },
    ]);
  });

  test('opens the rest of a sealed stock entry when the consume takes part of it', async () => {
    // Arrange
    const opens: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      stockEntriesHandler(A_PRODUCT_ID, [
        aStockEntry({ amount: 5, location_id: FROM_LOCATION, open: 0 }),
      ]),
      recordedConsume([], -2),
      recordBookingBodies(OPEN_URL, opens),
    );
    const row = await app.store({
      amount: 2,
      bookingType: 'consume',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0017 and issue #140. When the consume leaves a sealed stock
    // entry partly in stock, the server calls the Grocy open for the rest of
    // that stock entry. 5 less 2 is 3.
    expect(opens).toStrictEqual([{ amount: 3, stock_entry_id: A_STOCK_ID }]);
  });

  test('opens nothing when the consume takes a whole stock entry', async () => {
    // Arrange
    const opens: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      stockEntriesHandler(A_PRODUCT_ID, [
        aStockEntry({ amount: 2, location_id: FROM_LOCATION, open: 0 }),
      ]),
      recordedConsume([], -2),
      recordBookingBodies(OPEN_URL, opens),
    );
    const row = await app.store({
      amount: 2,
      bookingType: 'consume',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0017 and issue #140. A stock entry that the consume takes
    // fully gets no open.
    expect(opens).toStrictEqual([]);
  });

  test('keeps the consume, removes the pending scan, and returns the booking when the open fails', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      stockEntriesHandler(A_PRODUCT_ID, [
        aStockEntry({ amount: 5, location_id: FROM_LOCATION, open: 0 }),
      ]),
      http.post(CONSUME_URL, () => {
        return HttpResponse.json([
          aStockLogEntry({
            amount: -2,
            id: 703,
            stock_id: A_STOCK_ID,
            transaction_id: '1003',
            transaction_type: 'consume',
          }),
        ]);
      }),
      http.post(OPEN_URL, grocyFailure),
    );
    const row = await app.store({
      amount: 2,
      bookingType: 'consume',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
    });

    // Act
    const result = await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: ADR 0017 and issue #140. When the open fails, the consume stays
    // booked and the accept succeeds with the consume booking only.
    expect(result).toMatchObject({
      bookings: [{ amount: -2, id: 703, transactionType: 'consume' }],
      bookingType: 'consume',
      transactionId: '1003',
    });
    // Source: ADR 0017 and issue #140. The row leaves the queue. No operation
    // of the bookings controller reads a pending scan, so this test reads the
    // table.
    await expect(app.pendingScans.findOneBy({ id: row.id })).resolves.toBe(
      null,
    );
  });

  // Bug: https://github.com/the-dev-abides/grocy-next/issues/183. The amount
  // check also limits the named stock entry to the "from" location of the
  // row.
  test.fails(
    'accepts a stock entry at a location other than the "from" location',
    async () => {
      // Arrange
      const bodies: unknown[] = [];
      app.externalSystems.use(
        productHandler(A_PRODUCT_ID),
        noConversions(),
        stockEntriesHandler(A_PRODUCT_ID, [
          aStockEntry({ amount: 1, location_id: OTHER_LOCATION }),
        ]),
        recordedConsume(bodies, -1),
      );
      const row = await app.store({
        amount: 1,
        bookingType: 'consume',
        locationId: FROM_LOCATION,
        productId: A_PRODUCT_ID,
        stockEntryId: A_STOCK_ID,
      });

      // Act
      await app.controller.create({ pendingScanId: row.id });

      // Assert
      // Source: issue #140. The amount check uses the stock entry when the row
      // names one.
      expect(bodies).toMatchObject([{ stock_entry_id: A_STOCK_ID }]);
    },
  );
});

describe('BookingsController create, a Transfer', () => {
  const app = useBookingsTestApp();

  test('throws the no-to-location problem when the pending scan has no "to" location', async () => {
    // Arrange
    // The test declares no Grocy call, so a call fails the test.
    const row = await app.store({
      amount: 1,
      bookingType: 'transfer',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
      toLocationId: null,
    });

    // Act
    const call = app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #140. A Transfer with no `toLocationId` is refused with
    // the problem for the missing "to" location.
    await expect(call).rejects.toMatchObject({
      problem: { type: '/problems/no-to-location' },
    });
  });

  test('sends both locations and the stock entry to Grocy', async () => {
    // Arrange
    const bodies: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      noConversions(),
      recordBookingBodies(TRANSFER_URL, bodies),
    );
    const row = await app.store({
      amount: 1,
      bookingType: 'transfer',
      locationId: FROM_LOCATION,
      productId: A_PRODUCT_ID,
      stockEntryId: A_STOCK_ID,
      toLocationId: OTHER_LOCATION,
    });

    // Act
    await app.controller.create({ pendingScanId: row.id });

    // Assert
    // Source: issue #140 and issue #147. The server calls the Grocy transfer
    // with both locations and the stock entry when the row has one.
    expect(bodies).toMatchObject([
      {
        location_id_from: FROM_LOCATION,
        location_id_to: OTHER_LOCATION,
        stock_entry_id: A_STOCK_ID,
      },
    ]);
  });
});
