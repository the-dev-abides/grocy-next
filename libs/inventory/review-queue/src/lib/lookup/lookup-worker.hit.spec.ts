import { http, HttpResponse } from 'msw';

import { aPendingScanToStore } from '../../testing/a-pending-scan-to-store.ts';
import {
  answerOf,
  missAnswer,
  openFactsProduct,
  readUrlOf,
  useFakeOpenFacts,
} from '../../testing/fake-open-facts.ts';
import type { StartedLookupWorker } from '../../testing/start-lookup-worker.ts';
import { startLookupWorker } from '../../testing/start-lookup-worker.ts';

const A_CODE = '7394376616037';
const A_PRODUCT = { product_name: 'Oat drink' };

// The part of the tests of the lookup worker for a code that Open Facts holds.
describe('LookupWorker', () => {
  const openFacts = useFakeOpenFacts();
  let worker: StartedLookupWorker['worker'];
  let pendingScans: StartedLookupWorker['pendingScans'];
  let nutritionFacts: StartedLookupWorker['nutritionFacts'];

  beforeEach(async () => {
    ({ nutritionFacts, pendingScans, worker } = await startLookupWorker());
  });

  describe('after a hit', () => {
    test('stores the lookup result fields on the row', async () => {
      // Arrange
      openFacts.use(
        openFactsProduct(A_CODE, {
          brands: 'Oat Farm',
          image_front_url: 'http://images.openfoodfacts.test/front.400.jpg',
          packagings: [{ shape: { id: 'en:bottle' } }],
          product_name: 'Oat drink',
          product_quantity: 1000,
          product_quantity_unit: 'ml',
          quantity: '1 l',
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
      // Source: issue #88, the pending scan resource, lists the fields. ADR
      // 0011, amended by issue #131, adds the package shapes. No document gives
      // the form of `sourceUrl`, so no check reads it.
      expect(stored.lookupResult).toMatchObject({
        brand: 'Oat Farm',
        imageUrl: 'http://images.openfoodfacts.test/front.400.jpg',
        name: 'Oat drink',
        netQuantity: 1000,
        netQuantityUnit: 'ml',
        packageShapes: ['en:bottle'],
        quantityText: '1 l',
        service: 'Open Food Facts',
      });
    });

    test('records the lookup attempt on the row', async () => {
      // Arrange
      openFacts.use(openFactsProduct(A_CODE, A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      const stored = await pendingScans.findOneByOrFail({ id: row.id });
      // Source: issue #88, the lookup worker. A lookup sets `lastLookupAt` on
      // the row in every case.
      expect(stored.lastLookupAt).not.toBeNull();
    });

    test('writes one nutrition facts record', async () => {
      // Arrange
      openFacts.use(openFactsProduct(A_CODE, A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: issue #88, the nutrition facts record. It is written once per
      // successful lookup.
      await expect(nutritionFacts.count()).resolves.toBe(1);
    });

    test('links the nutrition facts record to the code as scanned and to no product', async () => {
      // Arrange
      openFacts.use(openFactsProduct('042100005264', A_PRODUCT));
      const row = await pendingScans.save(
        aPendingScanToStore({ code: '04252614' }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: issue #88, the nutrition facts record. It holds the code as
      // scanned and the product id, `null` until linked.
      await expect(nutritionFacts.find()).resolves.toMatchObject([
        { code: '04252614', productId: null },
      ]);
    });

    test('stores the nutrients per 100 and per serving in the typed columns', async () => {
      // Arrange
      openFacts.use(
        openFactsProduct(A_CODE, {
          nutriments: {
            carbohydrates_100g: 1,
            carbohydrates_serving: 2,
            'energy-kcal_100g': 3,
            'energy-kcal_serving': 4,
            'energy-kj_100g': 5,
            'energy-kj_serving': 6,
            fat_100g: 7,
            fat_serving: 8,
            fiber_100g: 9,
            fiber_serving: 10,
            proteins_100g: 11,
            proteins_serving: 12,
            salt_100g: 13,
            salt_serving: 14,
            'saturated-fat_100g': 15,
            'saturated-fat_serving': 16,
            sodium_100g: 17,
            sodium_serving: 18,
            sugars_100g: 19,
            sugars_serving: 20,
          },
          product_name: 'Oat drink',
        }),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: ADR 0011 and issue #88, the nutrition facts record. The record
      // has typed columns for energy in kJ and kcal, fat, saturated fat,
      // carbohydrates, sugars, fiber, proteins, salt, and sodium. The Open
      // Facts schema `product_nutrition.yaml` names the fields of the read.
      await expect(nutritionFacts.find()).resolves.toMatchObject([
        {
          carbohydratesPer100: 1,
          carbohydratesPerServing: 2,
          energyKcalPer100: 3,
          energyKcalPerServing: 4,
          energyKjPer100: 5,
          energyKjPerServing: 6,
          fatPer100: 7,
          fatPerServing: 8,
          fiberPer100: 9,
          fiberPerServing: 10,
          proteinsPer100: 11,
          proteinsPerServing: 12,
          saltPer100: 13,
          saltPerServing: 14,
          saturatedFatPer100: 15,
          saturatedFatPerServing: 16,
          sodiumPer100: 17,
          sodiumPerServing: 18,
          sugarsPer100: 19,
          sugarsPerServing: 20,
        },
      ]);
    });

    test('stores the serving, the scores, the ingredients, the tags, and the raw nutriments in the nutrition facts record', async () => {
      // Arrange
      openFacts.use(
        openFactsProduct(A_CODE, {
          additives_tags: ['en:e150'],
          allergens_tags: ['en:gluten'],
          ecoscore_grade: 'c',
          ecoscore_score: 55,
          ingredients_analysis_tags: ['en:vegan'],
          ingredients_text: 'Water, oats',
          nova_group: 3,
          nutrient_levels: { fat: 'low' },
          nutriments: { 'energy-kcal_100g': 46 },
          nutriscore_grade: 'b',
          nutrition_data_per: '100g',
          product_name: 'Oat drink',
          serving_quantity: 250,
          serving_quantity_unit: 'ml',
          serving_size: '250 ml',
          traces_tags: ['en:nuts'],
        }),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: ADR 0011 and issue #88, the nutrition facts record, list these
      // columns. The Open Facts schema files name the fields of the read.
      await expect(nutritionFacts.find()).resolves.toMatchObject([
        {
          additiveTags: ['en:e150'],
          allergenTags: ['en:gluten'],
          analysisTags: ['en:vegan'],
          dataBasis: '100g',
          ecoScoreGrade: 'c',
          ecoScoreScore: 55,
          ingredientsText: 'Water, oats',
          novaGroup: 3,
          nutrientLevels: { fat: 'low' },
          nutriments: { 'energy-kcal_100g': 46 },
          nutriScoreGrade: 'b',
          servingQuantity: 250,
          servingQuantityUnit: 'ml',
          servingSize: '250 ml',
          traceTags: ['en:nuts'],
        },
      ]);
    });

    test('stores the source fields in the nutrition facts record', async () => {
      // Arrange
      openFacts.use(
        openFactsProduct(A_CODE, {
          image_front_url: 'http://images.openfoodfacts.test/front.400.jpg',
          product_name: 'Oat drink',
        }),
      );
      const row = await pendingScans.save(
        aPendingScanToStore({ code: A_CODE }),
      );

      // Act
      worker.queue(row);
      await worker.runNext();

      // Assert
      // Source: ADR 0011 and issue #88, the nutrition facts record. The source
      // fields are the service name, the source URL, the licence, and the
      // image source URL. No document gives the text of the licence or the
      // form of the source URL, so no check reads them.
      await expect(nutritionFacts.find()).resolves.toMatchObject([
        {
          imageSourceUrl: 'http://images.openfoodfacts.test/front.400.jpg',
          service: 'Open Food Facts',
        },
      ]);
    });
  });

  describe('the read to Open Facts', () => {
    test('stores the result of a read with product_type=all', async () => {
      // Arrange
      // The fake holds the product only for a read with `product_type=all`.
      openFacts.use(
        http.get(readUrlOf(A_CODE), ({ request }) => {
          const { searchParams } = new URL(request.url);
          return searchParams.get('product_type') === 'all'
            ? answerOf(request, A_PRODUCT)
            : missAnswer();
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
      // Source: issue #88, the lookup worker. The provider sends one v3 read
      // with `product_type=all`.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test('stores the result of a read with the user agent of the app and the project', async () => {
      // Arrange
      // Source: issue #88, the lookup worker. The user agent is
      // `GrocyNext/<version> (https://github.com/the-dev-abides/grocy-next)`.
      // The test module gives the version 0.0.0. The fake holds the product
      // only for a read with this user agent.
      openFacts.use(
        http.get(readUrlOf(A_CODE), ({ request }) => {
          return request.headers.get('user-agent') ===
            'GrocyNext/0.0.0 (https://github.com/the-dev-abides/grocy-next)'
            ? answerOf(request, A_PRODUCT)
            : missAnswer();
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
      // Source: issue #88, the lookup worker, gives the user agent above.
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    });

    test.each([
      { host: 'world.openbeautyfacts.test', service: 'Open Beauty Facts' },
      { host: 'world.openpetfoodfacts.test', service: 'Open Pet Food Facts' },
      {
        host: 'world.openproductsfacts.test',
        service: 'Open Products Facts',
      },
    ])(
      'follows the redirect to $host and names the service $service',
      async ({ host, service }) => {
        // Arrange
        openFacts.use(
          http.get(readUrlOf(A_CODE), ({ request }) => {
            const target = new URL(request.url);
            target.host = host;
            return HttpResponse.redirect(target.href, 302);
          }),
          openFactsProduct(A_CODE, A_PRODUCT, `http://${host}`),
        );
        const row = await pendingScans.save(
          aPendingScanToStore({ code: A_CODE }),
        );

        // Act
        worker.queue(row);
        await worker.runNext();

        // Assert
        const stored = await pendingScans.findOneByOrFail({ id: row.id });
        // Source: issue #88, the lookup worker. The provider follows the
        // redirect and names the service after the final host. ADR 0011 names
        // the services of the Open Facts family.
        expect(stored.lookupResult).toMatchObject({ service });
      },
    );
  });
});
