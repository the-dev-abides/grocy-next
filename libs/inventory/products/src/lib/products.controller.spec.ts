import type { TestingModule } from '@nestjs/testing';

import {
  aCreatedObject,
  aGrocyError,
  aLocation,
  aProduct,
  aProductDetailsResponse,
  aQuantityUnit,
  aQuantityUnitConversion,
  aStockEntry,
} from '@grocy-next/shared-grocy-test-data';
import { Test } from '@nestjs/testing';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';

import type { CreateProduct } from './product.ts';

import { ProductsController } from './products.controller.ts';
import { ProductsModule } from './products.module.ts';
import { tableHandler } from '../testing/grocy-tables.ts';

const GROCY_URL = 'http://grocy.test/api';
const OBJECTS_URL = `${GROCY_URL}/objects`;
const COLLECTION_PATH = '/api/v2/products';
const A_PRODUCT_ID = 600;
const NO_SUCH_ID = 699;
const GRAM = 400;
const PACK = 401;

const grocy = setupServer();

// One write of the test to Grocy: the method, the path, and the body.
interface GrocyWrite {
  body: unknown;
  method: string;
  path: string;
}

// The fake Grocy master data that the ids of a create name: one location,
// the gram and the pack units, and no product group.
function masterDataHandlers() {
  return [
    tableHandler('locations', [aLocation()]),
    tableHandler('product_groups', []),
    tableHandler('quantity_units', [
      aQuantityUnit({ id: GRAM, name: 'g' }),
      aQuantityUnit({ id: PACK, name: 'Pack' }),
    ]),
  ];
}

// The fake Grocy product read of one product, with the stock entries in the
// order that Grocy answers them, and no resolved conversions.
function productReadHandlers(
  details: ReturnType<typeof aProductDetailsResponse>,
  stockEntries: ReturnType<typeof aStockEntry>[] = [],
) {
  const id = String(details.product.id);
  return [
    http.get(`${GROCY_URL}/stock/products/${id}`, () =>
      HttpResponse.json(details),
    ),
    http.get(`${GROCY_URL}/stock/products/${id}/entries`, () =>
      HttpResponse.json(stockEntries),
    ),
    http.get(`${OBJECTS_URL}/quantity_unit_conversions_resolved`, () =>
      HttpResponse.json([]),
    ),
  ];
}

// The fake Grocy for a product create. Grocy answers the new id. The
// conversion table of Grocy holds `conversionRows`: the trigger rows of the
// product and the household conversions. A read of the table applies the
// `product_id` filter of the request, as Grocy does. Each write goes into
// `writes`, so a test can check what reached Grocy.
function createHandlers(
  writes: GrocyWrite[],
  conversionRows: ReturnType<typeof aQuantityUnitConversion>[],
  details: ReturnType<typeof aProductDetailsResponse>,
) {
  async function record(request: Request): Promise<void> {
    const url = new URL(request.url);
    writes.push({
      body: await request.json(),
      method: request.method,
      path: url.pathname,
    });
  }
  return [
    ...masterDataHandlers(),
    http.post(`${OBJECTS_URL}/products`, async ({ request }) => {
      await record(request);
      return HttpResponse.json(aCreatedObject(A_PRODUCT_ID));
    }),
    http.get(`${OBJECTS_URL}/quantity_unit_conversions`, ({ request }) => {
      const { searchParams } = new URL(request.url);
      const filters = searchParams.getAll('query[]');
      const isProductFilter = filters.includes(
        `product_id=${String(A_PRODUCT_ID)}`,
      );
      return HttpResponse.json(
        isProductFilter
          ? conversionRows.filter((row) => row.product_id === A_PRODUCT_ID)
          : conversionRows,
      );
    }),
    http.post(
      `${OBJECTS_URL}/quantity_unit_conversions`,
      async ({ request }) => {
        await record(request);
        return HttpResponse.json(aCreatedObject(599));
      },
    ),
    http.put(
      `${OBJECTS_URL}/quantity_unit_conversions/:id`,
      async ({ request }) => {
        await record(request);
        return new HttpResponse(null, { status: 204 });
      },
    ),
    ...productReadHandlers(details),
  ];
}

// The writes to the conversion table of Grocy.
function conversionWritesOf(writes: readonly GrocyWrite[]): GrocyWrite[] {
  return writes.filter((write) =>
    write.path.startsWith('/api/objects/quantity_unit_conversions'),
  );
}

// The body of the short product form. The purchase unit and the stock unit
// decide the factor rule, so each test sets them.
function aForm(overrides: Partial<CreateProduct> = {}): CreateProduct {
  return {
    defaultDueDays: 0,
    locationId: 100,
    minStockAmount: 0,
    name: 'Rolled oats',
    purchaseToStockFactor: 1,
    purchaseUnitId: GRAM,
    stockUnitId: GRAM,
    ...overrides,
  };
}

// The Grocy product read of the new product. The stock unit is gram.
function aDetails(purchaseUnitId: number) {
  return aProductDetailsResponse({
    product: aProduct({
      id: A_PRODUCT_ID,
      name: 'Rolled oats',
      qu_id_purchase: purchaseUnitId,
      qu_id_stock: GRAM,
    }),
  });
}

describe('ProductsController', () => {
  let moduleRef: TestingModule;
  let controller: ProductsController;
  let request: IncomingMessage;
  let response: ServerResponse;

  beforeAll(() => {
    // A Grocy call that the test did not declare makes the test fail.
    grocy.listen({ onUnhandledFrame: 'error' });
  });

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ProductsModule],
    }).compile();
    controller = moduleRef.get(ProductsController);
    request = new IncomingMessage(new Socket());
    request.url = COLLECTION_PATH;
    response = new ServerResponse(request);
  });

  afterEach(async () => {
    grocy.resetHandlers();
    await moduleRef.close();
  });

  afterAll(() => {
    grocy.close();
  });

  describe('create', () => {
    test('creates the product in Grocy with the fields of the form', async () => {
      // Arrange
      const writes: GrocyWrite[] = [];
      grocy.use(...createHandlers(writes, [], aDetails(GRAM)));

      // Act
      await controller.create(
        aForm({ description: 'Whole grain' }),
        request,
        response,
      );

      // Assert
      // Source: issue #101. The server creates the product in Grocy with the
      // name, the location, the two units, and the other fields of the form.
      expect(writes[0]).toMatchObject({
        body: {
          description: 'Whole grain',
          location_id: 100,
          name: 'Rolled oats',
          qu_id_purchase: 400,
          qu_id_stock: 400,
        },
        method: 'POST',
        path: '/api/objects/products',
      });
    });

    test('returns the product as Grocy stores it', async () => {
      // Arrange
      grocy.use(...createHandlers([], [], aDetails(GRAM)));

      // Act
      const result = await controller.create(aForm(), request, response);

      // Assert
      // Source: issue #101. The response is the product. Source: spec #166,
      // user story 8. The create returns the stored product.
      expect(result).toMatchObject({
        id: 600,
        name: 'Rolled oats',
        purchaseUnitId: 400,
        stockUnitId: 400,
      });
    });

    test('sets the Location header to the path of the new product', async () => {
      // Arrange
      grocy.use(...createHandlers([], [], aDetails(GRAM)));

      // Act
      await controller.create(aForm(), request, response);

      // Assert
      // Source: ADR 0014. A create has a `Location` header with the path of
      // the new resource. Source: issue #101. The create is
      // `POST /api/v2/products`.
      expect(response.getHeader('Location')).toBe('/api/v2/products/600');
    });

    test('sets the factor on the conversion row of Grocy when the purchase unit differs from the stock unit', async () => {
      // Arrange
      const writes: GrocyWrite[] = [];
      const triggerRow = aQuantityUnitConversion({
        factor: 1,
        from_qu_id: PACK,
        id: 500,
        product_id: A_PRODUCT_ID,
        to_qu_id: GRAM,
      });
      grocy.use(...createHandlers(writes, [triggerRow], aDetails(PACK)));

      // Act
      await controller.create(
        aForm({
          purchaseToStockFactor: 500,
          purchaseUnitId: PACK,
          stockUnitId: GRAM,
        }),
        request,
        response,
      );

      // Assert
      // Source: issue #101. The server sets the factor on the conversion row
      // that the Grocy trigger created, when the purchase unit differs from
      // the stock unit.
      expect(conversionWritesOf(writes)).toStrictEqual([
        {
          body: { factor: 500 },
          method: 'PUT',
          path: '/api/objects/quantity_unit_conversions/500',
        },
      ]);
    });

    test('sets no factor when the purchase unit is the stock unit', async () => {
      // Arrange
      const writes: GrocyWrite[] = [];
      grocy.use(...createHandlers(writes, [], aDetails(GRAM)));

      // Act
      await controller.create(aForm(), request, response);

      // Assert
      // Source: issue #101. The server sets the factor only when the purchase
      // unit differs from the stock unit.
      expect(conversionWritesOf(writes)).toStrictEqual([]);
    });

    test('writes no product conversion when a household conversion covers the two units', async () => {
      // Arrange
      // The household has a conversion from the pack to the gram. The Grocy
      // trigger creates no row when a household conversion resolves the pair,
      // so the product has no conversion rows.
      const writes: GrocyWrite[] = [];
      const householdRow = aQuantityUnitConversion({
        factor: 500,
        from_qu_id: PACK,
        id: 501,
        product_id: null,
        to_qu_id: GRAM,
      });
      grocy.use(...createHandlers(writes, [householdRow], aDetails(PACK)));

      // Act
      await controller.create(
        aForm({
          purchaseToStockFactor: 500,
          purchaseUnitId: PACK,
          stockUnitId: GRAM,
        }),
        request,
        response,
      );

      // Assert
      // Source: issue #131. When a household conversion resolves the pair, the
      // product create writes no product conversion.
      expect(conversionWritesOf(writes)).toStrictEqual([]);
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(
        ...masterDataHandlers(),
        http.post(
          `${OBJECTS_URL}/products`,
          () => new HttpResponse(null, { status: 500 }),
        ),
      );

      // Act
      const call = controller.create(aForm(), request, response);

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('list', () => {
    test('returns the active products with the id, the name, and the description', async () => {
      // Arrange
      grocy.use(
        tableHandler('products', [
          aProduct({
            active: 1,
            description: 'Whole grain',
            id: 600,
            name: 'Rolled oats',
          }),
          aProduct({ active: 0, id: 601, name: 'Old oats' }),
        ]),
      );

      // Act
      const result = await controller.list();

      // Assert
      // Source: spec #166. The product list returns the active products only,
      // as Grocy does. Issue #42 is wrong on this point. Source: issue #103.
      // The list keeps `id`, `name`, and `description` only.
      expect(result).toStrictEqual({
        items: [{ description: 'Whole grain', id: 600, name: 'Rolled oats' }],
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(
        http.get(
          `${OBJECTS_URL}/products`,
          () => new HttpResponse(null, { status: 500 }),
        ),
      );

      // Act
      const call = controller.list();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('read', () => {
    test('returns the stock entries in the Grocy consume order', async () => {
      // Arrange
      // Grocy answers the stock entries in its consume order: the open stock
      // entry first, then the earlier due date.
      grocy.use(
        ...productReadHandlers(aDetails(GRAM), [
          aStockEntry({
            amount: 2,
            best_before_date: '2027-03-01',
            id: 901,
            open: 1,
            stock_id: 'stock-b',
          }),
          aStockEntry({
            amount: 5,
            best_before_date: '2027-01-01',
            id: 900,
            open: 0,
            stock_id: 'stock-a',
          }),
        ]),
      );

      // Act
      const result = await controller.read({ id: A_PRODUCT_ID });

      // Assert
      // Source: issue #103. `stockEntries` come in the Grocy consume order:
      // the default consume location first, then open entries, then the
      // earliest due date, then the earliest purchase date.
      expect(result.stockEntries).toStrictEqual([
        {
          amount: 2,
          dueDate: '2027-03-01',
          id: 901,
          locationId: 100,
          open: true,
          purchasedDate: null,
          stockId: 'stock-b',
        },
        {
          amount: 5,
          dueDate: '2027-01-01',
          id: 900,
          locationId: 100,
          open: false,
          purchasedDate: null,
          stockId: 'stock-a',
        },
      ]);
    });

    test('throws the not-found problem for an unknown id', async () => {
      // Arrange
      // Grocy refuses the read of an unknown product with 400.
      grocy.use(
        http.get(`${GROCY_URL}/stock/products/${String(NO_SUCH_ID)}`, () => {
          return HttpResponse.json(aGrocyError('Product does not exist'), {
            status: 400,
          });
        }),
      );

      // Act
      const call = controller.read({ id: NO_SUCH_ID });

      // Assert
      // Source: issue #91. An unknown id is the `/problems/not-found` problem.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/not-found' },
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(
        http.get(
          `${GROCY_URL}/stock/products/600`,
          () => new HttpResponse(null, { status: 500 }),
        ),
      );

      // Act
      const call = controller.read({ id: A_PRODUCT_ID });

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });
});
