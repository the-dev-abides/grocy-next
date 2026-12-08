import type { TestingModule } from '@nestjs/testing';
import type { Repository } from 'typeorm';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { DataSource } from 'typeorm';

import type {
  PendingScanToStore,
  StoredPendingScan,
} from './storage/stored-pending-scan.ts';

import { aPendingScanToStore } from '../testing/a-pending-scan-to-store.ts';
import {
  byBarcodeUrl,
  grocyFailure,
  grocyRefusal,
  knownBarcode,
  PRODUCT_BARCODES_URL,
  productRead,
  productUrl,
  unknownBarcode,
} from '../testing/fake-grocy.ts';
import { compileReviewQueueModule } from '../testing/review-queue-test-module.ts';
import { LookupWorker } from './lookup/lookup-worker.ts';
import { PendingScansController } from './pending-scans.controller.ts';
import { storedPendingScanSchema } from './storage/stored-pending-scan.ts';

// No real host has this name.
const OPEN_FACTS_URL = 'http://open-facts.test';
const COLLECTION_PATH = '/api/v2/pending-scans';
const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const NO_SUCH_ID = 999;
const A_PURCHASE_SCAN = { bookingType: 'purchase', code: A_CODE } as const;
const SET_THE_PRODUCT = { productId: A_PRODUCT_ID };
const GROCY_UNAVAILABLE = {
  problem: { type: '/problems/grocy-unavailable' },
};

const externalSystems = setupServer();

// The fake Open Facts read of one code. It answers with one product.
function openFactsProduct() {
  return http.get(`${OPEN_FACTS_URL}/api/v3/product/${A_CODE}`, () => {
    return HttpResponse.json({
      code: A_CODE,
      product: { product_name: 'Oat drink' },
      status: 'success',
    });
  });
}

// A real request to the collection path of the controller.
function aCreateRequest(): IncomingMessage {
  const request = new IncomingMessage(new Socket());
  request.url = COLLECTION_PATH;
  return request;
}

// A new response has the status 200. The status of a create starts at 201, so
// the check of a repeat scan can fail.
function aCreateResponse(request: IncomingMessage): ServerResponse {
  const response = new ServerResponse(request);
  response.statusCode = 201;
  return response;
}

// The calls that no handler of the running test answered. The Grocy client
// changes a failed call into a problem. Thus a test that expects a problem does
// not see the error of an undeclared call, and the code below makes the test
// fail.
const undeclaredCalls: string[] = [];

describe('PendingScansController', () => {
  let moduleRef: TestingModule;
  let controller: PendingScansController;
  let pendingScans: Repository<StoredPendingScan>;
  let request: IncomingMessage;
  let response: ServerResponse;

  // The module reads the lookup variables when it starts.
  async function startController(barcodeLookup: 'off' | 'on'): Promise<void> {
    vi.stubEnv('BARCODE_LOOKUP', barcodeLookup);
    vi.stubEnv('OPEN_FACTS_URL', OPEN_FACTS_URL);
    moduleRef = await compileReviewQueueModule();
    controller = moduleRef.get(PendingScansController);
    pendingScans = moduleRef
      .get(DataSource)
      .getRepository(storedPendingScanSchema);
    request = aCreateRequest();
    response = aCreateResponse(request);
  }

  function storeRow(
    overrides: Partial<PendingScanToStore>,
  ): Promise<StoredPendingScan> {
    return pendingScans.save(aPendingScanToStore(overrides));
  }

  beforeAll(() => {
    externalSystems.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  afterEach(async () => {
    externalSystems.resetHandlers();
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
    externalSystems.close();
  });

  describe('with BARCODE_LOOKUP=off', () => {
    beforeEach(async () => {
      await startController('off');
    });

    describe('create', () => {
      test('returns the stored row for a new code', async () => {
        // Arrange
        externalSystems.use(unknownBarcode(A_CODE));

        // Act
        const result = await controller.create(
          A_PURCHASE_SCAN,
          request,
          response,
        );

        // Assert
        // Source: ADR 0014. The body of a change is the resource as stored.
        await expect(controller.read({ id: result.id })).resolves.toStrictEqual(
          result,
        );
        // Source: ADR 0010. The row of the scan holds the code. A code that no
        // product barcode matches gives a row with no product and with no
        // lookup result yet.
        expect(result).toMatchObject({
          bookingType: 'purchase',
          code: A_CODE,
          lookupResult: null,
          productId: null,
        });
      });

      test('sets the Location header to the path of the new row', async () => {
        // Arrange
        externalSystems.use(unknownBarcode(A_CODE));

        // Act
        await controller.create(A_PURCHASE_SCAN, request, response);

        // Assert
        // Source: ADR 0014. A create has a `Location` header. ADR 0014 also
        // says that the id is an auto-increment column, so the first id is 1.
        // ADR 0010 gives the path `/api/v2/pending-scans/{id}`.
        expect(response.getHeader('Location')).toBe('/api/v2/pending-scans/1');
      });

      test('adds one to the open row and returns that row when a repeat scan has no barcode amount', async () => {
        // Arrange
        externalSystems.use(unknownBarcode(A_CODE));
        const open = await storeRow({ amount: 2, code: A_CODE });

        // Act
        const result = await controller.create(
          A_PURCHASE_SCAN,
          request,
          response,
        );

        // Assert
        // Source: ADR 0010. A new scan with the code of an open row of the same
        // booking type adds to that row. The merge adds one when the barcode
        // has no amount.
        expect(result).toMatchObject({ amount: 3, id: open.id });
      });

      test('adds the barcode amount to the open row when a repeat scan has a barcode amount', async () => {
        // Arrange
        externalSystems.use(
          knownBarcode(A_CODE, { id: A_PRODUCT_ID }, { amount: 4 }),
        );
        const open = await storeRow({ amount: 2, code: A_CODE });

        // Act
        const result = await controller.create(
          A_PURCHASE_SCAN,
          request,
          response,
        );

        // Assert
        // Source: ADR 0010. The merge adds the barcode amount when the barcode
        // has one.
        expect(result).toMatchObject({ amount: 6, id: open.id });
      });

      test('sets the status 200 for a repeat scan', async () => {
        // Arrange
        externalSystems.use(unknownBarcode(A_CODE));
        await storeRow({ code: A_CODE });

        // Act
        await controller.create(A_PURCHASE_SCAN, request, response);

        // Assert
        // Source: issue #88, the repeat rule. The create adds to the row and
        // returns it with `200` in place of `201`.
        expect(response.statusCode).toBe(200);
      });

      test('returns the open row with no change for a repeat Inventory scan', async () => {
        // Arrange
        externalSystems.use(
          knownBarcode(A_CODE, { id: A_PRODUCT_ID }, { amount: 3 }),
        );
        const open = await pendingScans.save(
          aPendingScanToStore({
            amount: 5,
            bookingType: 'inventory',
            code: A_CODE,
            productId: A_PRODUCT_ID,
          }),
        );

        // Act
        const result = await controller.create(
          { bookingType: 'inventory', code: A_CODE },
          request,
          response,
        );

        // Assert
        // Source: ADR 0010. A repeat Inventory scan of a product changes nothing
        // on its row.
        expect(result).toStrictEqual(open);
      });

      test('throws the unknown-id problem when Grocy refuses the product id', async () => {
        // Arrange
        externalSystems.use(
          http.get(productUrl(NO_SUCH_ID), () =>
            grocyRefusal('No product has this id.'),
          ),
        );

        // Act
        const call = controller.create(
          { bookingType: 'purchase', productId: NO_SUCH_ID },
          request,
          response,
        );

        // Assert
        // Source: ADR 0014. An id in the body that names nothing blocks the
        // change. Issue #88 names the problem `/problems/unknown-id`.
        await expect(call).rejects.toMatchObject({
          problem: { type: '/problems/unknown-id' },
        });
      });

      test('throws the unknown-id problem when the product is not active', async () => {
        // Arrange
        externalSystems.use(productRead(A_PRODUCT_ID, { active: 0 }));

        // Act
        const call = controller.create(
          { bookingType: 'purchase', productId: A_PRODUCT_ID },
          request,
          response,
        );

        // Assert
        // Source: issue #164. A product id that names no active product is the
        // unknown-id problem.
        await expect(call).rejects.toMatchObject({
          problem: { type: '/problems/unknown-id' },
        });
      });

      test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
        // Arrange
        externalSystems.use(http.get(byBarcodeUrl(A_CODE), grocyFailure));

        // Act
        const call = controller.create(A_PURCHASE_SCAN, request, response);

        // Assert
        // Source: ADR 0014. When Grocy answers 500, the problem type is
        // `/problems/grocy-unavailable`.
        await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
      });
    });

    describe('list', () => {
      test('returns every pending scan in the items envelope, most recent scan first', async () => {
        // Arrange
        // The more recent scan has the lower id, so only the scan time gives
        // the order.
        const recent = await pendingScans.save(
          aPendingScanToStore({
            code: A_CODE,
            scannedAt: '2026-01-02T00:00:00.000Z',
          }),
        );
        const older = await pendingScans.save(
          aPendingScanToStore({
            code: A_CODE,
            scannedAt: '2026-01-01T00:00:00.000Z',
          }),
        );

        // Act
        const result = await controller.list();

        // Assert
        // Source: ADR 0014. The list shape is an envelope `{"items": [...]}` and
        // nothing else. Issue #88 sorts the list by `scannedAt` descending.
        expect(result).toStrictEqual({ items: [recent, older] });
      });
    });

    describe('read', () => {
      test('returns the row', async () => {
        // Arrange
        const row = await storeRow({ code: A_CODE });

        // Act
        const result = await controller.read({ id: row.id });

        // Assert
        // Source: ADR 0014. A read answers with the resource.
        expect(result).toStrictEqual(row);
      });

      test('throws the not-found problem for an unknown id', async () => {
        // Act
        const call = controller.read({ id: NO_SUCH_ID });

        // Assert
        // Source: ADR 0014. When the id in the path names nothing, the problem
        // type is `/problems/not-found`.
        await expect(call).rejects.toMatchObject({
          problem: { type: '/problems/not-found' },
        });
      });
    });

    describe('update', () => {
      test('keeps an absent field as it is', async () => {
        // Arrange
        const row = await storeRow({ code: A_CODE, note: 'A note' });

        // Act
        const result = await controller.update({ id: row.id }, { amount: 5 });

        // Assert
        // Source: ADR 0014. In a `PATCH` body, an absent field stays as it is.
        expect(result).toMatchObject({ amount: 5, note: 'A note' });
      });

      test('clears a field that is null', async () => {
        // Arrange
        const row = await storeRow({ code: A_CODE, note: 'A note' });

        // Act
        const result = await controller.update({ id: row.id }, { note: null });

        // Assert
        // Source: ADR 0014. In a `PATCH` body, a field set to `null` clears it.
        expect(result.note).toBeNull();
      });

      test.each([
        { from: 'purchase', to: 'inventory' },
        { from: 'inventory', to: 'purchase' },
        { from: 'consume', to: 'purchase' },
        { from: 'transfer', to: 'inventory' },
      ] as const)(
        'throws the booking-type-fixed problem for a change from $from to $to',
        async ({ from, to }) => {
          // Arrange
          const row = await storeRow({ bookingType: from, code: A_CODE });

          // Act
          const call = controller.update({ id: row.id }, { bookingType: to });

          // Assert
          // Source: ADR 0010. An update can change the booking type between
          // `consume` and `transfer`, and no other change. Issue #88 names the
          // problem `/problems/booking-type-fixed`.
          await expect(call).rejects.toMatchObject({
            problem: { type: '/problems/booking-type-fixed' },
          });
        },
      );

      test('changes the booking type from consume to transfer', async () => {
        // Arrange
        const row = await storeRow({ bookingType: 'consume', code: A_CODE });

        // Act
        const result = await controller.update(
          { id: row.id },
          { bookingType: 'transfer' },
        );

        // Assert
        // Source: ADR 0010. An update can change the booking type between
        // `consume` and `transfer`.
        expect(result.bookingType).toBe('transfer');
      });

      test('writes the code to the product in Grocy when the update sets a product', async () => {
        // Arrange
        const writes: unknown[] = [];
        externalSystems.use(
          productRead(A_PRODUCT_ID),
          http.post(PRODUCT_BARCODES_URL, async ({ request: write }) => {
            writes.push(await write.json());
            return HttpResponse.json({ created_object_id: 800 });
          }),
        );
        const row = await storeRow({ code: A_CODE });

        // Act
        await controller.update({ id: row.id }, SET_THE_PRODUCT);

        // Assert
        // Source: ADR 0010. An update that sets an existing product adds the
        // code to that product in Grocy.
        expect(writes).toStrictEqual([
          { barcode: A_CODE, product_id: A_PRODUCT_ID },
        ]);
      });

      test('returns the id of the new product barcode when the update sets a product', async () => {
        // Arrange
        externalSystems.use(
          productRead(A_PRODUCT_ID),
          http.post(PRODUCT_BARCODES_URL, () =>
            HttpResponse.json({ created_object_id: 800 }),
          ),
        );
        const row = await storeRow({ code: A_CODE });

        // Act
        const result = await controller.update({ id: row.id }, SET_THE_PRODUCT);

        // Assert
        // Source: ADR 0014. When a change creates a second thing in Grocy, such
        // as the product barcode of an update, the resource carries its id.
        expect(result).toMatchObject({
          productBarcodeId: 800,
          productId: A_PRODUCT_ID,
        });
      });

      test('throws the grocy-refused problem when Grocy refuses the code', async () => {
        // Arrange
        externalSystems.use(
          productRead(A_PRODUCT_ID),
          http.post(PRODUCT_BARCODES_URL, () =>
            grocyRefusal('Another product has this code.'),
          ),
        );
        const row = await storeRow({ code: A_CODE });

        // Act
        const call = controller.update({ id: row.id }, SET_THE_PRODUCT);

        // Assert
        // Source: ADR 0014. A refusal from Grocy is `/problems/grocy-refused`,
        // with the Grocy message as `detail` and in the `grocy` field.
        await expect(call).rejects.toMatchObject({
          problem: {
            detail: 'Another product has this code.',
            grocy: { message: 'Another product has this code.', status: 400 },
            type: '/problems/grocy-refused',
          },
        });
      });

      test('throws the grocy-unavailable problem when Grocy answers 500 to the product read', async () => {
        // Arrange
        externalSystems.use(http.get(productUrl(A_PRODUCT_ID), grocyFailure));
        const row = await storeRow({ code: A_CODE });

        // Act
        const call = controller.update({ id: row.id }, SET_THE_PRODUCT);

        // Assert
        // Source: ADR 0014. When Grocy answers 500, the problem type is
        // `/problems/grocy-unavailable`.
        await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
      });

      test('throws the grocy-unavailable problem when Grocy answers 500 to the write of the code', async () => {
        // Arrange
        externalSystems.use(
          productRead(A_PRODUCT_ID),
          http.post(PRODUCT_BARCODES_URL, grocyFailure),
        );
        const row = await storeRow({ code: A_CODE });

        // Act
        const call = controller.update({ id: row.id }, SET_THE_PRODUCT);

        // Assert
        // Source: ADR 0014. When Grocy answers 500, the problem type is
        // `/problems/grocy-unavailable`.
        await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
      });
    });

    describe('delete', () => {
      test('returns the row as it was before the delete', async () => {
        // Arrange
        const row = await storeRow({ code: A_CODE });

        // Act
        const result = await controller.delete({ id: row.id });

        // Assert
        // Source: ADR 0014. A delete answers with the resource as it was before
        // the delete.
        expect(result).toStrictEqual(row);
      });

      test('removes the row', async () => {
        // Arrange
        const row = await storeRow({ code: A_CODE });

        // Act
        await controller.delete({ id: row.id });

        // Assert
        // Source: ADR 0010. A rejected pending scan leaves the queue.
        await expect(controller.read({ id: row.id })).rejects.toMatchObject({
          problem: { type: '/problems/not-found' },
        });
      });
    });
  });

  describe('with BARCODE_LOOKUP=on', () => {
    beforeEach(async () => {
      await startController('on');
    });

    test('hands a new code to the lookup worker', async () => {
      // Arrange
      externalSystems.use(unknownBarcode(A_CODE), openFactsProduct());

      // Act
      const created = await controller.create(
        A_PURCHASE_SCAN,
        request,
        response,
      );
      await moduleRef.get(LookupWorker).runNext();

      // Assert
      // Source: ADR 0011. The create call of a pending scan stores the row and
      // queues the lookup. The worker updates the row with the result.
      const stored = await controller.read({ id: created.id });
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });
  });
});
