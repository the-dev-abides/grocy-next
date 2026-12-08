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

import { MasterDataController } from './master-data.controller.ts';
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

// The fake Grocy objects endpoint of the conversions. The client reads every
// row with no filter.
function conversionTableHandler(rows: readonly { factor: number }[]) {
  return http.get(`${OBJECTS_URL}/quantity_unit_conversions`, () =>
    HttpResponse.json([...rows]),
  );
}

// The fake Grocy objects endpoint of one table, when Grocy answers 500.
function failingTableHandler(table: string) {
  return http.get(
    `${OBJECTS_URL}/${table}`,
    () => new HttpResponse(null, { status: 500 }),
  );
}

describe('MasterDataController', () => {
  let moduleRef: TestingModule;
  let controller: MasterDataController;

  beforeAll(() => {
    // A Grocy call that the test did not declare makes the test fail.
    grocy.listen({ onUnhandledFrame: 'error' });
  });

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ProductsModule],
    }).compile();
    controller = moduleRef.get(MasterDataController);
  });

  afterEach(async () => {
    grocy.resetHandlers();
    await moduleRef.close();
  });

  afterAll(() => {
    grocy.close();
  });

  describe('listLocations', () => {
    test('returns an active location as only the id and the name', async () => {
      // Arrange
      grocy.use(
        tableHandler('locations', [
          aLocation({ active: 1, id: 100, name: 'Pantry' }),
        ]),
      );

      // Act
      const result = await controller.listLocations();

      // Assert
      // Source: issue #96. Each list is the active rows of the Grocy table as
      // `{"items": [{id, name}]}`.
      expect(result).toStrictEqual({ items: [{ id: 100, name: 'Pantry' }] });
    });

    test('leaves out an inactive location', async () => {
      // Arrange
      grocy.use(
        tableHandler('locations', [
          aLocation({ active: 1, id: 100, name: 'Pantry' }),
          aLocation({ active: 0, id: 101 }),
        ]),
      );

      // Act
      const result = await controller.listLocations();

      // Assert
      // Source: issue #96. Each list holds only the active rows of the Grocy
      // table.
      expect(result).toStrictEqual({ items: [{ id: 100, name: 'Pantry' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('locations'));

      // Act
      const call = controller.listLocations();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });

    test('throws the grocy-unavailable problem when Grocy does not answer', async () => {
      // Arrange
      grocy.use(
        http.get(`${OBJECTS_URL}/locations`, () => HttpResponse.error()),
      );

      // Act
      const call = controller.listLocations();

      // Assert
      // Source: ADR 0014. When Grocy does not answer, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listStores', () => {
    test('returns an active store as only the id and the name', async () => {
      // Arrange
      grocy.use(
        tableHandler('shopping_locations', [
          aStore({ active: 1, id: 200, name: 'Corner shop' }),
        ]),
      );

      // Act
      const result = await controller.listStores();

      // Assert
      // Source: issue #96. Each list is the active rows of the Grocy table as
      // `{"items": [{id, name}]}`.
      expect(result).toStrictEqual({
        items: [{ id: 200, name: 'Corner shop' }],
      });
    });

    test('leaves out an inactive store', async () => {
      // Arrange
      grocy.use(
        tableHandler('shopping_locations', [
          aStore({ active: 1, id: 200, name: 'Corner shop' }),
          aStore({ active: 0, id: 201 }),
        ]),
      );

      // Act
      const result = await controller.listStores();

      // Assert
      // Source: issue #96. Each list holds only the active rows of the Grocy
      // table.
      expect(result).toStrictEqual({
        items: [{ id: 200, name: 'Corner shop' }],
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('shopping_locations'));

      // Act
      const call = controller.listStores();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listProductGroups', () => {
    test('returns an active product group as only the id and the name', async () => {
      // Arrange
      grocy.use(
        tableHandler('product_groups', [
          aProductGroup({ active: 1, id: 300, name: 'Dairy' }),
        ]),
      );

      // Act
      const result = await controller.listProductGroups();

      // Assert
      // Source: issue #96. Each list is the active rows of the Grocy table as
      // `{"items": [{id, name}]}`.
      expect(result).toStrictEqual({ items: [{ id: 300, name: 'Dairy' }] });
    });

    test('leaves out an inactive product group', async () => {
      // Arrange
      grocy.use(
        tableHandler('product_groups', [
          aProductGroup({ active: 1, id: 300, name: 'Dairy' }),
          aProductGroup({ active: 0, id: 301 }),
        ]),
      );

      // Act
      const result = await controller.listProductGroups();

      // Assert
      // Source: issue #96. Each list holds only the active rows of the Grocy
      // table.
      expect(result).toStrictEqual({ items: [{ id: 300, name: 'Dairy' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('product_groups'));

      // Act
      const call = controller.listProductGroups();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listQuantityUnits', () => {
    test('returns an active quantity unit as only the id and the name', async () => {
      // Arrange
      grocy.use(
        tableHandler('quantity_units', [
          aQuantityUnit({ active: 1, id: 400, name: 'Bag' }),
        ]),
      );

      // Act
      const result = await controller.listQuantityUnits();

      // Assert
      // Source: issue #96. Each list is the active rows of the Grocy table as
      // `{"items": [{id, name}]}`.
      expect(result).toStrictEqual({ items: [{ id: 400, name: 'Bag' }] });
    });

    test('leaves out an inactive quantity unit', async () => {
      // Arrange
      grocy.use(
        tableHandler('quantity_units', [
          aQuantityUnit({ active: 1, id: 400, name: 'Bag' }),
          aQuantityUnit({ active: 0, id: 401 }),
        ]),
      );

      // Act
      const result = await controller.listQuantityUnits();

      // Assert
      // Source: issue #96. Each list holds only the active rows of the Grocy
      // table.
      expect(result).toStrictEqual({ items: [{ id: 400, name: 'Bag' }] });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      grocy.use(failingTableHandler('quantity_units'));

      // Act
      const call = controller.listQuantityUnits();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });

  describe('listQuantityUnitConversions', () => {
    test('returns a conversion with no product as the from unit, the to unit, and the factor', async () => {
      // Arrange
      grocy.use(
        conversionTableHandler([
          aQuantityUnitConversion({
            factor: 500,
            from_qu_id: 400,
            product_id: null,
            to_qu_id: 401,
          }),
        ]),
      );

      // Act
      const result = await controller.listQuantityUnitConversions();

      // Assert
      // Source: issue #110. The list gives `fromQuantityUnitId`,
      // `toQuantityUnitId`, and `factor` for the conversions with no product.
      expect(result).toStrictEqual({
        items: [
          { factor: 500, fromQuantityUnitId: 400, toQuantityUnitId: 401 },
        ],
      });
    });

    test('leaves out a conversion of a product', async () => {
      // Arrange
      grocy.use(
        conversionTableHandler([
          aQuantityUnitConversion({
            factor: 500,
            from_qu_id: 400,
            product_id: null,
            to_qu_id: 401,
          }),
          aQuantityUnitConversion({ id: 501, product_id: 600 }),
        ]),
      );

      // Act
      const result = await controller.listQuantityUnitConversions();

      // Assert
      // Source: issue #110. A conversion of a product is not in the list.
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
      const call = controller.listQuantityUnitConversions();

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });
});
