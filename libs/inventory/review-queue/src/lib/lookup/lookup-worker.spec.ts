import { http, HttpResponse } from 'msw';

import { aPendingScanToStore } from '../../testing/a-pending-scan-to-store.ts';
import type { StartedLookupWorker } from '../../testing/fake-open-facts.ts';
import {
  productHandler,
  readUrlOf,
  startLookupWorker,
  useFakeOpenFacts,
} from '../../testing/fake-open-facts.ts';
import { compileReviewQueueModule } from '../../testing/review-queue-test-module.ts';

const A_CODE = '7394376616037';
const A_PRODUCT = { product_name: 'Oat drink' };

describe('LookupWorker', () => {
  const openFacts = useFakeOpenFacts();
  let worker: StartedLookupWorker['worker'];
  let pendingScans: StartedLookupWorker['pendingScans'];
  let nutritionFacts: StartedLookupWorker['nutritionFacts'];

  describe('the lookup variables', () => {
    test('runs the lookup when BARCODE_LOOKUP is not set', async () => {
      // Arrange
      vi.stubEnv('BARCODE_LOOKUP', undefined);
      ({ nutritionFacts, pendingScans, worker } = await startLookupWorker());
      openFacts.use(productHandler(A_CODE, A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the lookup worker. The default of `BARCODE_LOOKUP`
      // is `on`.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test('reads the real Open Food Facts host when OPEN_FACTS_URL is not set', async () => {
      // Arrange
      vi.stubEnv('OPEN_FACTS_URL', undefined);
      ({ nutritionFacts, pendingScans, worker } = await startLookupWorker());
      openFacts.use(
        productHandler(A_CODE, A_PRODUCT, 'https://world.openfoodfacts.org'),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the lookup worker. The default of `OPEN_FACTS_URL`
      // is `https://world.openfoodfacts.org`.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test('stops the start with a message that names BARCODE_LOOKUP when its value is wrong', async () => {
      // Arrange
      vi.stubEnv('BARCODE_LOOKUP', 'maybe');

      // Act
      const start = compileReviewQueueModule();

      // Assert
      // Source: issue #88, the testing decisions. A start with a wrong value
      // fails with the message that names the variable.
      await expect(start).rejects.toThrow('BARCODE_LOOKUP');
    });

    test('stops the start with a message that names OPEN_FACTS_URL when its value is wrong', async () => {
      // Arrange
      vi.stubEnv('OPEN_FACTS_URL', 'not a URL');

      // Act
      const start = compileReviewQueueModule();

      // Assert
      // Source: issue #88, the testing decisions. A start with a wrong value
      // fails with the message that names the variable.
      await expect(start).rejects.toThrow('OPEN_FACTS_URL');
    });
  });

  describe('with BARCODE_LOOKUP=off', () => {
    beforeEach(async () => {
      vi.stubEnv('BARCODE_LOOKUP', 'off');
      ({ nutritionFacts, pendingScans, worker } = await startLookupWorker());
    });

    test('leaves the row with no change after queue and runNext', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: issue #88, the lookup worker. The lookup off means the worker
      // queues nothing.
      await expect(
        pendingScans.findOneByOrFail({ id: row.id }),
      ).resolves.toStrictEqual(row);
    });

    test('leaves an old open row with no change after the start and runNext', async () => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      await worker.onApplicationBootstrap();
      await worker.runNext();

      // Assert
      // Source: issue #88, the lookup worker. The lookup off means the worker
      // queues nothing.
      await expect(
        pendingScans.findOneByOrFail({ id: row.id }),
      ).resolves.toStrictEqual(row);
    });
  });

  describe('with BARCODE_LOOKUP=on', () => {
    beforeEach(async () => {
      ({ nutritionFacts, pendingScans, worker } = await startLookupWorker());
    });

    test.each([
      {
        answer: () => HttpResponse.json({ status: 'failure' }, { status: 404 }),
        name: 'a miss',
      },
      {
        answer: () => new HttpResponse(null, { status: 429 }),
        name: 'a 429',
      },
      {
        answer: () => HttpResponse.error(),
        name: 'a network error',
      },
    ])(
      'leaves the row with no lookup result and no error after $name, and records the attempt',
      async ({ answer }) => {
        // Arrange
        openFacts.use(http.get(readUrlOf(A_CODE), answer));
        const row = await pendingScans.save(
          aPendingScanToStore({ code: A_CODE }),
        );

        // Act
        worker.queue(row);
        await worker.runNext();

        // Assert
        const stored = await pendingScans.findOneByOrFail({ id: row.id });
        // Source: issue #88, the lookup worker. A miss, a timeout, a 429, or a
        // network error leaves the row with no lookup result and no error.
        expect(stored).toMatchObject({ error: null, lookupResult: null });
        // Source: issue #88, the lookup worker. A lookup sets `lastLookupAt` on
        // the row in every case.
        expect(stored.lastLookupAt).not.toBeNull();
      },
    );

    test('leaves the row with no lookup result and no error after a timeout, and records the attempt', async () => {
      // Arrange
      // The read has a product, so only the timeout can keep the result away.
      openFacts.use(productHandler(A_CODE, A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );
      const timedOut = AbortSignal.abort(
        new DOMException('The read timed out.', 'TimeoutError'),
      );
      vi.stubGlobal(
        'AbortSignal',
        class extends AbortSignal {
          static override timeout(): AbortSignal {
            return timedOut;
          }
        },
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the lookup worker. A miss, a timeout, a 429, or a
      // network error leaves the row with no lookup result and no error.
      expect(stored).toMatchObject({ error: null, lookupResult: null });
      // Source: issue #88, the lookup worker. A lookup sets `lastLookupAt` on
      // the row in every case.
      expect(stored.lastLookupAt).not.toBeNull();
    });

    test('writes no nutrition facts record after a miss', async () => {
      // Arrange
      openFacts.use(
        http.get(readUrlOf(A_CODE), () =>
          HttpResponse.json({ status: 'failure' }, { status: 404 }),
        ),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: issue #88, the nutrition facts record. It is written once per
      // successful lookup.
      await expect(nutritionFacts.count()).resolves.toBe(0);
    });

    test.each([
      { code: '96385074', name: '8 digits' },
      { code: '012345678905', name: '12 digits' },
      { code: '4006381333931', name: '13 digits' },
      { code: '14006381333938', name: '14 digits' },
    ])('gives a lookup to a code of $name', async ({ code }) => {
      // Arrange
      openFacts.use(productHandler(code, A_PRODUCT));
      const row = await pendingScans.save(aPendingScanToStore({ code }));

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the create call, and ADR 0011. A code of 8, 12, 13,
      // or 14 digits gets the lookup.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test.each([
      { code: '4011', name: 'a typed produce code of 4 digits' },
      { code: '1234567', name: 'a code of 7 digits' },
      { code: '123456789', name: 'a code of 9 digits' },
      { code: '12345678901', name: 'a code of 11 digits' },
      { code: '123456789012345', name: 'a code of 15 digits' },
      { code: 'ABC12345', name: 'a Code 128 value of 8 characters' },
    ])('gives no lookup to $name', async ({ code }) => {
      // Arrange
      const row = await pendingScans.save(aPendingScanToStore({ code }));

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0011. The online lookup runs only for a code of 8, 12, 13,
      // or 14 digits.
      expect(stored.lastLookupAt).toBeNull();
    });

    test.each([
      { fields: { productId: 100 }, name: 'a known code' },
      { fields: { writeInName: 'Home-made jam' }, name: 'a write-in name' },
    ])('gives no lookup to a row with $name', async ({ fields }) => {
      // Arrange
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE, ...fields }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #97, the acceptance criteria. A known code, a typed
      // produce code, and a row with a write-in name get no lookup.
      expect(stored.lastLookupAt).toBeNull();
    });

    test('reads Open Facts with the 12-digit UPC-A form of a UPC-E code', async () => {
      // Arrange
      // Only the UPC-A form has a product. An undeclared read fails the test.
      openFacts.use(productHandler('042100005264', A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: '04252614' }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the create call, and ADR 0011. For the lookup only,
      // the server expands a UPC-E code to its 12-digit UPC-A form. The GS1
      // expansion of the UPC-E code 04252614 is 042100005264.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    describe('after the start', () => {
      test('gives its lookup result to an old open row with no product and no attempt', async () => {
        // Arrange
        openFacts.use(productHandler(A_CODE, A_PRODUCT));
        const row = await pendingScans.save(
          aPendingScanToStore({ code: A_CODE }),
        );

        // Act
        await worker.onApplicationBootstrap();
        await worker.runNext();

        // Assert
        const stored = await pendingScans.findOneByOrFail({ id: row.id });
        // Source: issue #88, the lookup worker. At start the worker queues every
        // open pending scan with no product and no `lastLookupAt`.
        expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
      });

      test('gives no lookup to an old open row with a product', async () => {
        // Arrange
        const row = await pendingScans.save(
          aPendingScanToStore({ code: A_CODE, productId: 100 }),
        );

        // Act
        await worker.onApplicationBootstrap();
        await worker.runNext();

        // Assert
        const stored = await pendingScans.findOneByOrFail({ id: row.id });
        // Source: issue #88, the lookup worker. At start the worker queues only
        // an open pending scan with no product and no `lastLookupAt`.
        expect(stored.lastLookupAt).toBeNull();
      });

      test('gives no lookup to an old open row with an attempt', async () => {
        // Arrange
        // The read has a product, so a new lookup would store a result.
        openFacts.use(productHandler(A_CODE, A_PRODUCT));
        const row = await pendingScans.save(
          aPendingScanToStore({
            code: A_CODE,
            lastLookupAt: '2026-01-01T00:00:00.000Z',
          }),
        );

        // Act
        await worker.onApplicationBootstrap();
        await worker.runNext();

        // Assert
        const stored = await pendingScans.findOneByOrFail({ id: row.id });
        // Source: issue #88, the lookup worker. At start the worker queues only
        // an open pending scan with no product and no `lastLookupAt`.
        expect(stored.lookupResult).toBeNull();
      });
    });
  });
});
