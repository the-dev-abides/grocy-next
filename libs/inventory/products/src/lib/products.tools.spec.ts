import type { TestingModule } from '@nestjs/testing';

import {
  activeRowsOf,
  aCreatedObject,
  aGrocyError,
  aLocation,
  aProduct,
  aProductDetailsResponse,
  aQuantityUnit,
  aStockEntry,
} from '@grocy-next/shared-grocy-test-data';
import { Test } from '@nestjs/testing';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { GrocyClient } from './grocy/grocy-client.ts';
import { ProductsModule } from './products.module.ts';
import { ProductsService } from './products.service.ts';
import { ProductsTools } from './products.tools.ts';

const GROCY_URL = 'http://grocy.test/api';
const OBJECTS_URL = `${GROCY_URL}/objects`;

const A_PRODUCT_ID = 600;

function productUrl(id: number): string {
  return `${GROCY_URL}/stock/products/${String(id)}`;
}

// The fake Grocy answer of a call that fails with the status 500.
function grocyFailure() {
  return new HttpResponse(null, { status: 500 });
}

// The fake Grocy reads of one product that has no conversion and no stock
// entry, as the product read and the product create read it.
function productReads(product: Parameters<typeof aProduct>[0]) {
  const id = product?.id ?? A_PRODUCT_ID;
  return [
    http.get(productUrl(id), () => {
      return HttpResponse.json(
        aProductDetailsResponse({ product: aProduct({ ...product, id }) }),
      );
    }),
    http.get(`${OBJECTS_URL}/quantity_unit_conversions_resolved`, () =>
      HttpResponse.json([]),
    ),
    http.get(`${productUrl(id)}/entries`, () => HttpResponse.json([])),
  ];
}

const grocy = setupServer();

describe('ProductsTools', () => {
  let moduleRef: TestingModule;
  let tools: ProductsTools;

  beforeAll(() => {
    // A Grocy call that the test did not declare makes the test fail.
    grocy.listen({ onUnhandledFrame: 'error' });
  });

  // The API app provides the tools, so the test builds them with the real
  // client and the real service that the module exports.
  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ProductsModule],
    }).compile();
    tools = new ProductsTools(
      moduleRef.get(GrocyClient),
      moduleRef.get(ProductsService),
    );
  });

  afterEach(async () => {
    grocy.resetHandlers();
    await moduleRef.close();
  });

  afterAll(() => {
    grocy.close();
  });

  describe('getProduct', () => {
    test('returns the product with its stock and its stock entries, as the product read does', async () => {
      // Arrange
      grocy.use(
        http.get(productUrl(A_PRODUCT_ID), () => {
          return HttpResponse.json(
            aProductDetailsResponse({
              product: aProduct({
                description: 'Whole milk',
                id: A_PRODUCT_ID,
                location_id: 100,
                name: 'Milk',
                qu_id_consume: 400,
                qu_id_purchase: 400,
                qu_id_stock: 400,
              }),
              stock_amount: 3,
            }),
          );
        }),
        http.get(`${OBJECTS_URL}/quantity_unit_conversions_resolved`, () =>
          HttpResponse.json([]),
        ),
        http.get(`${productUrl(A_PRODUCT_ID)}/entries`, () => {
          return HttpResponse.json([
            aStockEntry({
              amount: 3,
              best_before_date: '2026-03-01',
              id: 900,
              location_id: 100,
              open: 0,
              product_id: A_PRODUCT_ID,
              purchased_date: '2026-02-01',
              stock_id: 'stock-900',
            }),
          ]);
        }),
      );

      // Act
      const result = await tools.getProduct({ id: A_PRODUCT_ID });

      // Assert
      // Source: issue #115 and ADR 0012. `get_product` returns the same body
      // as `GET /api/v2/products/{id}`: the product with its stock and its
      // stock entries.
      expect(result).toStrictEqual({
        canBeOpened: true,
        consumeLocationId: null,
        consumeUnitId: 400,
        conversions: [],
        defaultDueDays: 0,
        description: 'Whole milk',
        hasPicture: false,
        id: A_PRODUCT_ID,
        isParent: false,
        locationId: 100,
        minStockAmount: 0,
        name: 'Milk',
        productGroupId: null,
        purchaseToStockFactor: 1,
        purchaseUnitId: 400,
        stockAmount: 3,
        stockEntries: [
          {
            amount: 3,
            dueDate: '2026-03-01',
            id: 900,
            locationId: 100,
            open: false,
            purchasedDate: '2026-02-01',
            stockId: 'stock-900',
          },
        ],
        stockUnitId: 400,
        subProductStockEntries: [],
        tareWeight: null,
      });
    });

    test('throws the not-found problem for an unknown product id', async () => {
      // Arrange
      grocy.use(
        http.get(productUrl(699), () => {
          return HttpResponse.json(aGrocyError('Product does not exist.'), {
            status: 400,
          });
        }),
      );

      // Act
      const call = tools.getProduct({ id: 699 });

      // Assert
      // Source: issue #115. `get_product` for an unknown id returns the 404
      // Problem Details body.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/not-found' },
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(http.get(productUrl(A_PRODUCT_ID), grocyFailure));

      // Act
      const call = tools.getProduct({ id: A_PRODUCT_ID });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('createProduct', () => {
    test('returns the new product as Grocy stores it, as the product create does', async () => {
      // Arrange
      grocy.use(
        http.get(`${OBJECTS_URL}/locations`, ({ request }) => {
          return HttpResponse.json(
            activeRowsOf([aLocation({ id: 100 })], request.url),
          );
        }),
        http.get(`${OBJECTS_URL}/product_groups`, () => HttpResponse.json([])),
        http.get(`${OBJECTS_URL}/quantity_units`, ({ request }) => {
          return HttpResponse.json(
            activeRowsOf([aQuantityUnit({ id: 400 })], request.url),
          );
        }),
        http.post(`${OBJECTS_URL}/products`, () =>
          HttpResponse.json(aCreatedObject(A_PRODUCT_ID)),
        ),
        ...productReads({
          id: A_PRODUCT_ID,
          location_id: 100,
          name: 'Milk',
          qu_id_purchase: 400,
          qu_id_stock: 400,
        }),
      );

      // Act
      const result = await tools.createProduct({
        defaultDueDays: 0,
        locationId: 100,
        minStockAmount: 0,
        name: 'Milk',
        purchaseToStockFactor: 1,
        purchaseUnitId: 400,
        stockUnitId: 400,
      });

      // Assert
      // Source: issue #115. `create_product` returns the stored product as the
      // Next API does.
      expect(result).toMatchObject({
        id: A_PRODUCT_ID,
        locationId: 100,
        name: 'Milk',
        purchaseUnitId: 400,
        stockUnitId: 400,
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(http.get(`${OBJECTS_URL}/:table`, grocyFailure));

      // Act
      const call = tools.createProduct({
        defaultDueDays: 0,
        locationId: 100,
        minStockAmount: 0,
        name: 'Milk',
        purchaseToStockFactor: 1,
        purchaseUnitId: 400,
        stockUnitId: 400,
      });

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listProducts', () => {
    test('returns each product as the id, the name, and the description in the items list', async () => {
      // Arrange
      grocy.use(
        http.get(`${OBJECTS_URL}/products`, ({ request }) => {
          return HttpResponse.json(
            activeRowsOf(
              [
                aProduct({ description: 'Whole milk', id: 600, name: 'Milk' }),
                aProduct({ description: null, id: 601, name: 'Bread' }),
              ],
              request.url,
            ),
          );
        }),
      );

      // Act
      const result = await tools.listProducts();

      // Assert
      // Source: issue #114 and ADR 0012. `list_products` returns the Next API
      // product list in the `items` envelope.
      expect(result).toStrictEqual({
        items: [
          { description: 'Whole milk', id: 600, name: 'Milk' },
          { description: null, id: 601, name: 'Bread' },
        ],
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(http.get(`${OBJECTS_URL}/products`, grocyFailure));

      // Act
      const call = tools.listProducts();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });
});
