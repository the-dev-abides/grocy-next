import type { TestingModule } from '@nestjs/testing';
import type { Repository } from 'typeorm';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { DataSource } from 'typeorm';

import { aPendingScanToStore } from '../../testing/a-pending-scan-to-store.ts';
import { compileReviewQueueModule } from '../../testing/review-queue-test-module.ts';
import type { StoredNutritionFacts } from '../storage/stored-nutrition-facts.ts';
import { storedNutritionFactsSchema } from '../storage/stored-nutrition-facts.ts';
import type { StoredPendingScan } from '../storage/stored-pending-scan.ts';
import { storedPendingScanSchema } from '../storage/stored-pending-scan.ts';
import { LookupWorker } from './lookup-worker.ts';

// No real host has this name.
const OPEN_FACTS_URL = 'http://open-facts.test';
const A_CODE = '7394376616037';

const openFacts = setupServer();

// The fake Open Facts read of one code. It answers with one product.
function productHandler(code: string) {
  return http.get(`${OPEN_FACTS_URL}/api/v3/product/${code}`, () => {
    return HttpResponse.json({
      code,
      product: {
        brands: 'Oat Farm',
        image_front_url: 'http://images.open-facts.test/front.400.jpg',
        nutriments: { 'energy-kcal_100g': 46 },
        packagings: [{ shape: { id: 'en:bottle' } }],
        product_name: 'Oat drink',
        product_quantity: 1000,
        product_quantity_unit: 'ml',
        quantity: '1 l',
      },
      status: 'success',
    });
  });
}

// The calls that no handler of the running test answered. The worker catches a
// failed read and counts it as a miss. Thus the test itself does not see the
// error of an undeclared call, and the code below makes the test fail.
const undeclaredCalls: string[] = [];

describe('LookupWorker', () => {
  let moduleRef: TestingModule;
  let worker: LookupWorker;
  let pendingScans: Repository<StoredPendingScan>;
  let nutritionFacts: Repository<StoredNutritionFacts>;

  // The module reads the lookup variables when it starts.
  async function startWorker(barcodeLookup: 'off' | 'on'): Promise<void> {
    vi.stubEnv('BARCODE_LOOKUP', barcodeLookup);
    vi.stubEnv('OPEN_FACTS_URL', OPEN_FACTS_URL);
    moduleRef = await compileReviewQueueModule();
    worker = moduleRef.get(LookupWorker);
    const dataSource = moduleRef.get(DataSource);
    pendingScans = dataSource.getRepository(storedPendingScanSchema);
    nutritionFacts = dataSource.getRepository(storedNutritionFactsSchema);
  }

  beforeAll(() => {
    openFacts.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  afterEach(async () => {
    openFacts.resetHandlers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await moduleRef.close();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test did not declare these calls:\n${calls.join('\n')}`,
      );
    }
  });

  afterAll(() => {
    openFacts.close();
  });

  describe('with BARCODE_LOOKUP=off', () => {
    beforeEach(async () => {
      await startWorker('off');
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
      // Source: ADR 0011. One environment variable turns the online lookup off.
      await expect(
        pendingScans.findOneByOrFail({ id: row.id }),
      ).resolves.toStrictEqual(row);
    });
  });

  describe('with BARCODE_LOOKUP=on', () => {
    beforeEach(async () => {
      await startWorker('on');
    });

    test('stores the lookup result on the row after a hit', async () => {
      // Arrange
      openFacts.use(productHandler(A_CODE));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0010 and ADR 0011. The lookup result is a fixed set of
      // fields. The name is `product_name`. The lookup result keeps the package
      // shapes.
      expect(stored.lookupResult).toMatchObject({
        brand: 'Oat Farm',
        imageUrl: 'http://images.open-facts.test/front.400.jpg',
        name: 'Oat drink',
        netQuantity: 1000,
        netQuantityUnit: 'ml',
        packageShapes: ['en:bottle'],
        quantityText: '1 l',
      });
    });

    test('writes one nutrition facts record after a hit', async () => {
      // Arrange
      openFacts.use(productHandler(A_CODE));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: ADR 0011. The nutrition facts record is one row per lookup. It
      // holds typed columns for energy in kcal per 100 g or 100 ml, and the raw
      // `nutriments` object.
      await expect(nutritionFacts.find()).resolves.toMatchObject([
        {
          energyKcalPer100: 46,
          nutriments: { 'energy-kcal_100g': 46 },
        },
      ]);
    });

    test('leaves the row with no lookup result and no error after a miss, and records the attempt', async () => {
      // Arrange
      openFacts.use(
        http.get(`${OPEN_FACTS_URL}/api/v3/product/${A_CODE}`, () => {
          return HttpResponse.json(
            { code: A_CODE, status: 'failure' },
            { status: 404 },
          );
        }),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0011. A miss leaves the row with no lookup result and no
      // error.
      expect(stored.lookupResult).toBeNull();
      // Source: ADR 0011. A miss leaves the row with no lookup result and no
      // error.
      expect(stored.error).toBeNull();
      // Source: ADR 0011. The pending scan records the time of its last lookup
      // attempt.
      expect(stored.lastLookupAt).not.toBeNull();
    });

    test('leaves the row with no lookup result and no error after a timeout, and records the attempt', async () => {
      // Arrange
      // The read has a product, so only the timeout can keep the result away.
      openFacts.use(productHandler(A_CODE));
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
      // Source: ADR 0011. A timeout leaves the row with no lookup result and no
      // error.
      expect(stored.lookupResult).toBeNull();
      // Source: ADR 0011. A timeout leaves the row with no lookup result and no
      // error.
      expect(stored.error).toBeNull();
      // Source: ADR 0011. The pending scan records the time of its last lookup
      // attempt.
      expect(stored.lastLookupAt).not.toBeNull();
    });

    test('leaves the row with no lookup result and no error after a network error, and records the attempt', async () => {
      // Arrange
      openFacts.use(
        http.get(`${OPEN_FACTS_URL}/api/v3/product/${A_CODE}`, () =>
          HttpResponse.error(),
        ),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0011. A network error leaves the row with no lookup result
      // and no error.
      expect(stored.lookupResult).toBeNull();
      // Source: ADR 0011. A network error leaves the row with no lookup result
      // and no error.
      expect(stored.error).toBeNull();
      // Source: ADR 0011. The pending scan records the time of its last lookup
      // attempt.
      expect(stored.lastLookupAt).not.toBeNull();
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

    test('reads Open Facts with the 12-digit UPC-A form of a UPC-E code', async () => {
      // Arrange
      // Only the UPC-A form has a product. An undeclared read fails the test.
      openFacts.use(productHandler('042100005264'));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: '04252614' }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0011. For the lookup only, the server expands a UPC-E code
      // to its 12-digit UPC-A form. The GS1 expansion of the UPC-E code
      // 04252614 is 042100005264.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test('gives its lookup result to an old open row with no product and no attempt after the start', async () => {
      // Arrange
      openFacts.use(productHandler(A_CODE));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      await worker.onApplicationBootstrap();
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: ADR 0011. At start, the worker re-queues every open pending scan
      // with no product and no attempt.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });
  });
});
