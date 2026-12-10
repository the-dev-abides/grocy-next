import type { TestingModule } from '@nestjs/testing';

import {
  activeRowsOf,
  aLocation,
  aProductGroup,
  aQuantityUnit,
  aQuantityUnitConversion,
  aStore,
} from '@grocy-next/shared-grocy-test-data';
import { Test } from '@nestjs/testing';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { GrocyClient } from './grocy/grocy-client.ts';
import { MasterDataTools } from './master-data.tools.ts';
import { ProductsModule } from './products.module.ts';

const OBJECTS_URL = 'http://grocy.test/api/objects';

const grocy = setupServer();

// The fake Grocy objects endpoint of one table. It applies the `active=1`
// filter of the request, as Grocy does.
function tableHandler(table: string, rows: readonly { active: number }[]) {
  return http.get(`${OBJECTS_URL}/${table}`, ({ request }) =>
    HttpResponse.json(activeRowsOf(rows, request.url)),
  );
}

// The fake Grocy objects endpoint of one table, when Grocy answers 500.
function failingTableHandler(table: string) {
  return http.get(
    `${OBJECTS_URL}/${table}`,
    () => new HttpResponse(null, { status: 500 }),
  );
}

describe('MasterDataTools', () => {
  let moduleRef: TestingModule;
  let tools: MasterDataTools;

  beforeAll(() => {
    // A Grocy call that the test did not declare makes the test fail.
    grocy.listen({ onUnhandledFrame: 'error' });
  });

  // The API app provides the tools, so the test builds them with the real
  // client that the module exports.
  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ProductsModule],
    }).compile();
    tools = new MasterDataTools(moduleRef.get(GrocyClient));
  });

  afterEach(async () => {
    grocy.resetHandlers();
    await moduleRef.close();
  });

  afterAll(() => {
    grocy.close();
  });

  describe('listLocations', () => {
    test('returns the active locations as an items list of ids and names', async () => {
      // Arrange
      grocy.use(
        tableHandler('locations', [
          aLocation({ active: 1, id: 100, name: 'Pantry' }),
          aLocation({ active: 0, id: 101, name: 'Old shelf' }),
        ]),
      );

      // Act
      const result = await tools.listLocations();

      // Assert
      // Source: issue #115 and issue #96. Each list tool returns an `items`
      // list of the id and the name of each active row.
      expect(result).toStrictEqual({ items: [{ id: 100, name: 'Pantry' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('locations'));

      // Act
      const call = tools.listLocations();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listStores', () => {
    test('returns the active stores as an items list of ids and names', async () => {
      // Arrange
      grocy.use(
        tableHandler('shopping_locations', [
          aStore({ active: 1, id: 200, name: 'Corner shop' }),
          aStore({ active: 0, id: 201, name: 'Closed shop' }),
        ]),
      );

      // Act
      const result = await tools.listStores();

      // Assert
      // Source: issue #115 and issue #96. Each list tool returns an `items`
      // list of the id and the name of each active row.
      expect(result).toStrictEqual({
        items: [{ id: 200, name: 'Corner shop' }],
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('shopping_locations'));

      // Act
      const call = tools.listStores();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listProductGroups', () => {
    test('returns the active product groups as an items list of ids and names', async () => {
      // Arrange
      grocy.use(
        tableHandler('product_groups', [
          aProductGroup({ active: 1, id: 300, name: 'Dairy' }),
          aProductGroup({ active: 0, id: 301, name: 'Old group' }),
        ]),
      );

      // Act
      const result = await tools.listProductGroups();

      // Assert
      // Source: issue #115 and issue #96. Each list tool returns an `items`
      // list of the id and the name of each active row.
      expect(result).toStrictEqual({ items: [{ id: 300, name: 'Dairy' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('product_groups'));

      // Act
      const call = tools.listProductGroups();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listQuantityUnits', () => {
    test('returns the active quantity units as an items list of ids and names', async () => {
      // Arrange
      grocy.use(
        tableHandler('quantity_units', [
          aQuantityUnit({ active: 1, id: 400, name: 'Bag' }),
          aQuantityUnit({ active: 0, id: 401, name: 'Old unit' }),
        ]),
      );

      // Act
      const result = await tools.listQuantityUnits();

      // Assert
      // Source: issue #115 and issue #96. Each list tool returns an `items`
      // list of the id and the name of each active row.
      expect(result).toStrictEqual({ items: [{ id: 400, name: 'Bag' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('quantity_units'));

      // Act
      const call = tools.listQuantityUnits();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listQuantityUnitConversions', () => {
    test('returns only the conversions with no product as an items list', async () => {
      // Arrange
      grocy.use(
        http.get(`${OBJECTS_URL}/quantity_unit_conversions`, () => {
          return HttpResponse.json([
            aQuantityUnitConversion({
              factor: 500,
              from_qu_id: 400,
              id: 500,
              product_id: null,
              to_qu_id: 401,
            }),
            aQuantityUnitConversion({ id: 501, product_id: 600 }),
          ]);
        }),
      );

      // Act
      const result = await tools.listQuantityUnitConversions();

      // Assert
      // Source: issue #115 and issue #110. The tool returns the from unit, the
      // to unit, and the factor of each conversion with no product.
      expect(result).toStrictEqual({
        items: [
          { factor: 500, fromQuantityUnitId: 400, toQuantityUnitId: 401 },
        ],
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('quantity_unit_conversions'));

      // Act
      const call = tools.listQuantityUnitConversions();

      // Assert
      // Source: ADR 0015 section 14 and ADR 0014. When Grocy answers 500, the
      // problem type is `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });
});
