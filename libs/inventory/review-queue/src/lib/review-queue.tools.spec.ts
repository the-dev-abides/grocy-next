import type { TestingModule } from '@nestjs/testing';
import type { Repository } from 'typeorm';

import { aStockLogEntry } from '@grocy-next/shared-grocy-test-data';
import { HttpException } from '@nestjs/common';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { DataSource } from 'typeorm';

import { aPendingScanToStore } from '../testing/a-pending-scan-to-store.ts';
import {
  barcodeUrl,
  failingBarcodeHandler,
  failingProductHandler,
  GROCY_URL,
  noConversionsHandler,
  productHandler,
  productUrl,
  purchaseHandler,
  transferHandler,
} from '../testing/fake-grocy-stock.ts';
import { compileReviewQueueModule } from '../testing/review-queue-test-module.ts';
import { BookingsService } from './bookings.service.ts';
import { PendingScansService } from './pending-scans.service.ts';
import { ReviewQueueTools } from './review-queue.tools.ts';
import type { StoredPendingScan } from './storage/stored-pending-scan.ts';
import { storedPendingScanSchema } from './storage/stored-pending-scan.ts';

// A typed code has one form, so the code resolution makes one Grocy read.
const A_CODE = '4011';
const A_PRODUCT_ID = 600;

const grocy = setupServer();

// The fake Grocy answer of a refusal: the status 400 with a message.
function refusal(message: string) {
  return HttpResponse.json({ error_message: message }, { status: 400 });
}

// The fake Grocy read of a code that no product has.
function noBarcodeMatchHandler(code: string) {
  return http.get(barcodeUrl(code), () => refusal('No match.'));
}

// The calls that no handler of the running test answered. The code below makes
// the test fail, also when the code under test catches the error of the call.
const undeclaredCalls: string[] = [];

describe('ReviewQueueTools', () => {
  let moduleRef: TestingModule;
  let tools: ReviewQueueTools;
  let pendingScans: Repository<StoredPendingScan>;

  beforeAll(() => {
    grocy.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  // The module reads the lookup variables when it starts. With the lookup
  // off, no create starts a lookup. The API app provides the tools, so the test
  // builds them with the two real services that the module exports.
  beforeEach(async () => {
    vi.stubEnv('BARCODE_LOOKUP', 'off');
    moduleRef = await compileReviewQueueModule();
    tools = new ReviewQueueTools(
      moduleRef.get(BookingsService),
      moduleRef.get(PendingScansService),
    );
    pendingScans = moduleRef
      .get(DataSource)
      .getRepository(storedPendingScanSchema);
  });

  afterEach(async () => {
    grocy.resetHandlers();
    vi.unstubAllEnvs();
    await moduleRef.close();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test did not declare these calls:\n${calls.join('\n')}`,
      );
    }
  });

  afterAll(() => {
    grocy.close();
  });

  describe('createBooking', () => {
    test('returns the booking with the stock log row of the Grocy answer', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(
        productHandler(A_PRODUCT_ID),
        noConversionsHandler(),
        purchaseHandler(A_PRODUCT_ID, [
          aStockLogEntry({
            amount: 2,
            best_before_date: '2026-03-01',
            id: 701,
            location_id: 101,
            note: 'A note',
            price: 1.5,
            purchased_date: '2026-02-01',
            shopping_location_id: 201,
            stock_row_id: 801,
            transaction_id: 'transaction-1',
            transaction_type: 'purchase',
          }),
        ]),
      );

      // Act
      const result = await tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: spec #89 and spec #88. The tool returns the booking with the
      // stock log row of the Grocy answer, mapped to the Next API fields.
      expect(result).toMatchObject({
        bookings: [
          {
            amount: 2,
            dueDate: '2026-03-01',
            id: 701,
            locationId: 101,
            note: 'A note',
            price: 1.5,
            purchasedDate: '2026-02-01',
            stockEntryId: 801,
            storeId: 201,
            transactionType: 'purchase',
          },
        ],
        bookingType: 'purchase',
        pendingScanId: row.id,
        productId: A_PRODUCT_ID,
        transactionId: 'transaction-1',
      });
    });

    test('removes the accepted row from the queue', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(
        productHandler(A_PRODUCT_ID),
        noConversionsHandler(),
        purchaseHandler(A_PRODUCT_ID, [aStockLogEntry()]),
      );

      // Act
      await tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010 and spec #88. An accepted pending scan leaves the
      // queue.
      await expect(tools.getPendingScan({ id: row.id })).rejects.toMatchObject({
        problem: { type: '/problems/not-found' },
      });
    });

    test('accepts a Transfer pending scan', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({
          amount: 1,
          bookingType: 'transfer',
          locationId: 100,
          productId: A_PRODUCT_ID,
          toLocationId: 101,
        }),
      );
      grocy.use(
        productHandler(A_PRODUCT_ID),
        noConversionsHandler(),
        transferHandler(A_PRODUCT_ID, [
          aStockLogEntry({ id: 701, transaction_type: 'transfer_from' }),
          aStockLogEntry({ id: 702, transaction_type: 'transfer_to' }),
        ]),
      );

      // Act
      const result = await tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010. The accept tool takes the new booking types.
      expect(result).toMatchObject({
        bookings: [
          { id: 701, transactionType: 'transfer_from' },
          { id: 702, transactionType: 'transfer_to' },
        ],
        bookingType: 'transfer',
      });
    });

    test('throws the no-product problem for a pending scan with no product', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      const call = tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: spec #89. The accept of a pending scan with no product returns
      // the `/problems/no-product` body.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/no-product' },
      });
    });

    test('throws the grocy-refused problem with the Grocy message when Grocy refuses', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(
        productHandler(A_PRODUCT_ID),
        noConversionsHandler(),
        http.post(`${productUrl(A_PRODUCT_ID)}/add`, () =>
          refusal('Grocy refused the purchase.'),
        ),
      );

      // Act
      const call = tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0012, spec #89, and spec #88. The error is the Next API
      // error body with the Grocy message included. The MCP server hides nothing.
      await expect(call).rejects.toMatchObject({
        problem: {
          grocy: { message: 'Grocy refused the purchase.' },
          type: '/problems/grocy-refused',
        },
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(failingProductHandler(A_PRODUCT_ID));

      // Act
      const call = tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });

    test('throws an HttpException when Grocy answers 500', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(failingProductHandler(A_PRODUCT_ID));

      // Act
      const call = tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0012 and spec #89. Every error that a tool can return is an
      // `HttpException`, so no error becomes the generic internal error.
      await expect(call).rejects.toBeInstanceOf(HttpException);
    });
  });

  describe('createPendingScan', () => {
    test('returns the stored row for a product with no code', async () => {
      // Arrange
      grocy.use(productHandler(A_PRODUCT_ID));

      // Act
      const result = await tools.createPendingScan({
        bookingType: 'purchase',
        productId: A_PRODUCT_ID,
      });

      // Assert
      // Source: spec #89. The tool returns the stored row as the Next API does.
      expect(result).toMatchObject({
        bookingType: 'purchase',
        code: null,
        productId: A_PRODUCT_ID,
      });
      await expect(
        tools.getPendingScan({ id: result.id }),
      ).resolves.toStrictEqual(result);
    });

    test('returns a second row and leaves the first row unchanged after a second identical call', async () => {
      // Arrange
      grocy.use(noBarcodeMatchHandler(A_CODE));
      const first = await tools.createPendingScan({
        bookingType: 'purchase',
        code: A_CODE,
      });

      // Act
      const second = await tools.createPendingScan({
        bookingType: 'purchase',
        code: A_CODE,
      });

      // Assert
      // Source: ADR 0010 and spec #89. A pending scan from the MCP server never
      // merges. A second identical call returns a second row with a new id.
      expect(second.id).not.toBe(first.id);
      await expect(
        tools.getPendingScan({ id: first.id }),
      ).resolves.toStrictEqual(first);
    });

    test('takes a Transfer pending scan with its "to" location', async () => {
      // Arrange
      grocy.use(productHandler(A_PRODUCT_ID));

      // Act
      const result = await tools.createPendingScan({
        bookingType: 'transfer',
        locationId: 100,
        productId: A_PRODUCT_ID,
        toLocationId: 101,
      });

      // Assert
      // Source: ADR 0010. The create tool takes the new booking types and fields.
      expect(result).toMatchObject({
        bookingType: 'transfer',
        locationId: 100,
        toLocationId: 101,
      });
    });

    test('takes a Consume pending scan', async () => {
      // Arrange
      grocy.use(
        productHandler(A_PRODUCT_ID),
        http.get(`${GROCY_URL}/user/settings`, () => {
          return HttpResponse.json({
            stock_default_consume_amount: 1,
            stock_default_consume_amount_use_quick_consume_amount: false,
          });
        }),
      );

      // Act
      const result = await tools.createPendingScan({
        bookingType: 'consume',
        locationId: 100,
        productId: A_PRODUCT_ID,
      });

      // Assert
      // Source: ADR 0010. The create tool takes the new booking types and fields.
      expect(result).toMatchObject({
        bookingType: 'consume',
        locationId: 100,
        spoiled: false,
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingBarcodeHandler(A_CODE));

      // Act
      const call = tools.createPendingScan({
        bookingType: 'purchase',
        code: A_CODE,
      });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('getPendingScan', () => {
    test('returns the row with the given id', async () => {
      // Arrange
      await pendingScans.save(aPendingScanToStore({ code: '1111' }));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      const result = await tools.getPendingScan({ id: row.id });

      // Assert
      // Source: spec #88 and spec #89. `GET /api/v2/pending-scans/{id}` returns
      // one row. The tool returns the same body as the operation.
      expect(result).toStrictEqual(row);
    });
  });

  describe('updatePendingScan', () => {
    test('returns the row with the given id and the changes', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE, note: 'Old note' }),
      );

      // Act
      const result = await tools.updatePendingScan({
        id: row.id,
        note: 'New note',
      });

      // Assert
      // Source: spec #88 and spec #89. The `PATCH` returns the row. The tool
      // returns the same body as the operation.
      expect(result).toMatchObject({ id: row.id, note: 'New note' });
    });

    test('stores the changes on the row with the given id only', async () => {
      // Arrange
      const otherRow = await pendingScans.save(
        aPendingScanToStore({ code: '1111', note: 'Old note' }),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE, note: 'Old note' }),
      );

      // Act
      await tools.updatePendingScan({ id: row.id, note: 'New note' });

      // Assert
      // Source: spec #88 and spec #89. `PATCH /api/v2/pending-scans/{id}` updates
      // a field of that row. The input of the tool takes `id` and the patch.
      await expect(tools.getPendingScan({ id: row.id })).resolves.toMatchObject(
        {
          note: 'New note',
        },
      );
      await expect(
        tools.getPendingScan({ id: otherRow.id }),
      ).resolves.toStrictEqual(otherRow);
    });

    test('returns the row with the id of the new product barcode when the update sets a product', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );
      grocy.use(
        productHandler(A_PRODUCT_ID),
        http.post(`${GROCY_URL}/objects/product_barcodes`, () =>
          HttpResponse.json({ created_object_id: '801' }),
        ),
      );

      // Act
      const result = await tools.updatePendingScan({
        id: row.id,
        productId: A_PRODUCT_ID,
      });

      // Assert
      // Source: spec #89. An update that sets a product returns the row with
      // `productBarcodeId` set.
      expect(result).toMatchObject({
        id: row.id,
        productBarcodeId: 801,
        productId: A_PRODUCT_ID,
      });
    });

    test('flips the booking type from Consume to Transfer', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ bookingType: 'consume', code: A_CODE }),
      );

      // Act
      const result = await tools.updatePendingScan({
        bookingType: 'transfer',
        id: row.id,
        toLocationId: 101,
      });

      // Assert
      // Source: ADR 0010. The update tool takes the new booking types and
      // fields. An update can change the booking type between Consume and
      // Transfer.
      expect(result).toMatchObject({
        bookingType: 'transfer',
        toLocationId: 101,
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );
      grocy.use(failingProductHandler(A_PRODUCT_ID));

      // Act
      const call = tools.updatePendingScan({
        id: row.id,
        productId: A_PRODUCT_ID,
      });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('deletePendingScan', () => {
    test('returns the row as it was before the delete', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      const result = await tools.deletePendingScan({ id: row.id });

      // Assert
      // Source: spec #89 and spec #88. The delete returns the row as it was.
      expect(result).toStrictEqual(row);
    });

    test('leaves no row, so a read of the id throws the not-found problem', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      await tools.deletePendingScan({ id: row.id });

      // Assert
      // Source: spec #89. After the delete, `get_pending_scan` for that id
      // returns the 404 body.
      await expect(tools.getPendingScan({ id: row.id })).rejects.toMatchObject({
        problem: { type: '/problems/not-found' },
      });
    });
  });

  describe('listPendingScans', () => {
    test('returns every pending scan in the items envelope, sorted by scan time with the most recent first', async () => {
      // Arrange
      const earlier = await pendingScans.save(
        aPendingScanToStore({
          code: '1111',
          scannedAt: '2026-01-01T00:00:00.000Z',
        }),
      );
      const latest = await pendingScans.save(
        aPendingScanToStore({
          code: '2222',
          scannedAt: '2026-01-03T00:00:00.000Z',
        }),
      );
      const middle = await pendingScans.save(
        aPendingScanToStore({
          code: '3333',
          scannedAt: '2026-01-02T00:00:00.000Z',
        }),
      );

      // Act
      const result = await tools.listPendingScans();

      // Assert
      // Source: spec #88 and ADR 0014. The list is the full list as
      // `{"items": [...]}`, sorted by `scannedAt` descending.
      expect(result).toStrictEqual({ items: [latest, middle, earlier] });
    });
  });
});
