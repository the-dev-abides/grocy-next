import type { TestingModule } from '@nestjs/testing';
import type { Repository } from 'typeorm';

import {
  aProduct,
  aProductDetailsResponse,
  aStockLogEntry,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { DataSource } from 'typeorm';

import { aPendingScanToStore } from '../testing/a-pending-scan-to-store.ts';
import { compileReviewQueueModule } from '../testing/review-queue-test-module.ts';
import { BookingsService } from './bookings.service.ts';
import { PendingScansService } from './pending-scans.service.ts';
import { ReviewQueueTools } from './review-queue.tools.ts';
import type { StoredPendingScan } from './storage/stored-pending-scan.ts';
import { storedPendingScanSchema } from './storage/stored-pending-scan.ts';

const GROCY_URL = 'http://grocy.test/api';
// A typed code has one form, so the code resolution makes one Grocy read.
const A_CODE = '4011';
const A_PRODUCT_ID = 600;

const grocy = setupServer();

// The fake Grocy product read. It answers with one active product.
function productHandler() {
  return http.get(`${GROCY_URL}/stock/products/${String(A_PRODUCT_ID)}`, () => {
    return HttpResponse.json(
      aProductDetailsResponse({ product: aProduct({ id: A_PRODUCT_ID }) }),
    );
  });
}

// The fake Grocy product read, when Grocy answers 500.
function failingProductHandler() {
  return http.get(
    `${GROCY_URL}/stock/products/${String(A_PRODUCT_ID)}`,
    () => new HttpResponse(null, { status: 500 }),
  );
}

// The fake Grocy read of the conversions of a product. The product has one
// unit, so it has no conversion.
function noConversionsHandler() {
  return http.get(
    `${GROCY_URL}/objects/quantity_unit_conversions_resolved`,
    () => HttpResponse.json([]),
  );
}

// The fake Grocy purchase. It answers with one stock log row.
function purchaseHandler(entry: ReturnType<typeof aStockLogEntry>) {
  return http.post(
    `${GROCY_URL}/stock/products/${String(A_PRODUCT_ID)}/add`,
    () => HttpResponse.json([entry]),
  );
}

// The fake Grocy read of a barcode. Grocy refuses a code that no product has.
function noBarcodeMatchHandler() {
  return http.get(`${GROCY_URL}/stock/products/by-barcode/${A_CODE}`, () =>
    HttpResponse.json({ error_message: 'No match.' }, { status: 400 }),
  );
}

// The fake Grocy read of a barcode, when Grocy answers 500.
function failingBarcodeHandler() {
  return http.get(
    `${GROCY_URL}/stock/products/by-barcode/${A_CODE}`,
    () => new HttpResponse(null, { status: 500 }),
  );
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
    test('returns the booking with the values that Grocy stored', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(
        productHandler(),
        noConversionsHandler(),
        purchaseHandler(
          aStockLogEntry({
            amount: 2,
            id: 701,
            transaction_id: 'transaction-1',
            transaction_type: 'purchase',
          }),
        ),
      );

      // Act
      const result = await tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010 and ADR 0012. The accept response carries the booking
      // with the values that Grocy stored. The tool result is the body of the
      // Next API.
      expect(result).toMatchObject({
        bookings: [{ amount: 2, id: 701, transactionType: 'purchase' }],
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
        productHandler(),
        noConversionsHandler(),
        purchaseHandler(aStockLogEntry()),
      );

      // Act
      await tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0010. An accepted pending scan leaves the queue.
      await expect(pendingScans.findOneBy({ id: row.id })).resolves.toBeNull();
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ amount: 2, productId: A_PRODUCT_ID }),
      );
      grocy.use(failingProductHandler());

      // Act
      const call = tools.createBooking({ pendingScanId: row.id });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('createPendingScan', () => {
    test('returns the stored row', async () => {
      // Arrange
      grocy.use(noBarcodeMatchHandler());

      // Act
      const result = await tools.createPendingScan({
        bookingType: 'purchase',
        code: A_CODE,
      });

      // Assert
      // Source: ADR 0010 and ADR 0012. The response is the stored row. The tool
      // result is the body of the Next API.
      expect(result).toMatchObject({ bookingType: 'purchase', code: A_CODE });
      await expect(
        pendingScans.findOneByOrFail({ id: result.id }),
      ).resolves.toStrictEqual(result);
    });

    test('makes a new row and leaves the open row with the same code unchanged', async () => {
      // Arrange
      const openRow = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );
      grocy.use(noBarcodeMatchHandler());

      // Act
      const result = await tools.createPendingScan({
        bookingType: 'purchase',
        code: A_CODE,
      });

      // Assert
      // Source: ADR 0010. A pending scan from the MCP server never merges.
      expect(result.id).not.toBe(openRow.id);
      await expect(
        pendingScans.findOneByOrFail({ id: openRow.id }),
      ).resolves.toStrictEqual(openRow);
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingBarcodeHandler());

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
      // Source: ADR 0012 and ADR 0014. The tool result is the body of the Next
      // API. The body of a read is the resource.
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
      // Source: ADR 0012 and ADR 0014. The tool result is the body of the Next
      // API. The body of a change is the resource as stored.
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
      // Source: ADR 0010 and ADR 0012. `PATCH /api/v2/pending-scans/{id}` updates
      // any field of that row. One tool method mirrors each operation.
      await expect(
        pendingScans.findOneByOrFail({ id: row.id }),
      ).resolves.toMatchObject({ note: 'New note' });
      await expect(
        pendingScans.findOneByOrFail({ id: otherRow.id }),
      ).resolves.toStrictEqual(otherRow);
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );
      grocy.use(failingProductHandler());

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
      // Source: ADR 0012 and ADR 0014. The tool result is the body of the Next
      // API. The body of a delete is the resource as it was before the delete.
      expect(result).toStrictEqual(row);
    });

    test('removes the row from the queue', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      await tools.deletePendingScan({ id: row.id });

      // Assert
      // Source: ADR 0010. A rejected pending scan leaves the queue.
      await expect(pendingScans.findOneBy({ id: row.id })).resolves.toBeNull();
    });
  });

  describe('listPendingScans', () => {
    test('returns every pending scan in the items envelope', async () => {
      // Arrange
      const first = await pendingScans.save(
        aPendingScanToStore({ code: '1111' }),
      );
      const second = await pendingScans.save(
        aPendingScanToStore({ code: '2222' }),
      );

      // Act
      const result = await tools.listPendingScans();

      // Assert
      // Source: ADR 0012 and ADR 0014. The tool result is the body of the Next
      // API. The list shape is `{"items": [...]}` and nothing else. A full list
      // has no cut-off. No ADR gives the direction of the sort, so this check
      // does not depend on the order.
      expect(result).toStrictEqual({
        items: expect.arrayContaining([first, second]),
      });
      expect(result.items).toHaveLength(2);
    });
  });
});
