import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  conversionRow,
  locationRow,
  productDetails,
  productRow,
  quantityUnitRow,
} from '../testing/grocy/grocy-rows.ts';
import type { GrocyCreated } from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  answerStockEntries,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the conversion factor of the product create', () => {
  it('sets the factor of the form on the conversion row that Grocy made', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 302, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '212' };
    // The Grocy trigger made the row 431 for the new product, from the
    // purchase unit to the stock unit. The row 430 is a row of a different
    // product.
    const conversions = [
      conversionRow({
        factor: 6,
        from_qu_id: 302,
        id: 430,
        product_id: 211,
        to_qu_id: 303,
      }),
      conversionRow({
        factor: 1,
        from_qu_id: 302,
        id: 431,
        product_id: 212,
        to_qu_id: 303,
      }),
    ];
    const stored = productDetails({
      has_childs: false,
      product: productRow({ id: 212, name: 'Heinz Beanz 4 x 415 g' }),
    });
    // The change of the conversion row in Grocy, as the server sent it.
    const grocyChange: { body?: unknown; url?: string } = {};
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(`${GROCY_URLS.conversions}/:id`, async ({ request }) => {
        grocyChange.body = await request.json();
        grocyChange.url = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${GROCY_URLS.stockProducts}/212`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/212/entries`,
        answerStockEntries(212, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Heinz Beanz 4 x 415 g',
        purchaseToStockFactor: 4,
        purchaseUnitId: 302,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a create answers 201.
    expect(response.statusCode).toBe(201);
    // Source: spec #88, the factor goes on the row of the Grocy trigger.
    expect(grocyChange).toStrictEqual({
      body: { factor: 4 },
      url: 'http://grocy.test/api/objects/quantity_unit_conversions/431',
    });
  });

  it('gives the product the factor of the household conversion that resolves the two units', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 304, name: 'Kilogram' }),
      quantityUnitRow({ active: 1, id: 305, name: 'Gram' }),
    ];
    const created: GrocyCreated = { created_object_id: '213' };
    // The household has the conversion from Kilogram to Gram. Thus the Grocy
    // trigger made no conversion row for the new product.
    const conversions = [
      conversionRow({
        factor: 1000,
        from_qu_id: 304,
        id: 407,
        product_id: null,
        to_qu_id: 305,
      }),
    ];
    const stored = productDetails({
      has_childs: false,
      product: productRow({
        id: 213,
        name: 'Kirkland Signature Whole Grain Rolled Oats 4.45 kg',
        qu_id_purchase: 304,
        qu_id_stock: 305,
      }),
      qu_conversion_factor_purchase_to_stock: 1000,
    });
    // The test declares no write to the conversions of Grocy. A write is then
    // a Grocy call that the test did not declare. The shared setup in
    // `test-app.ts` records that call and fails the test after it ends.
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.get(`${GROCY_URLS.stockProducts}/213`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/213/entries`,
        answerStockEntries(213, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Kirkland Signature Whole Grain Rolled Oats 4.45 kg',
        purchaseUnitId: 304,
        stockUnitId: 305,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a create answers 201.
    expect(response.statusCode).toBe(201);
    // Source: ticket #131, no product conversion; ADR 0014, stored values.
    expect(response.json()).toMatchObject({ purchaseToStockFactor: 1000 });
  });

  it('creates a product whose purchase unit is the stock unit', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '214' };
    const stored = productDetails({
      has_childs: false,
      product: productRow({
        id: 214,
        name: 'Heinz Cream of Tomato Soup 400 g',
        qu_id_purchase: 303,
        qu_id_stock: 303,
      }),
      qu_conversion_factor_purchase_to_stock: 1,
    });
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(`${GROCY_URLS.stockProducts}/214`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/214/entries`,
        answerStockEntries(214, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a create answers 201.
    expect(response.statusCode).toBe(201);
    // Source: ticket #101, a create with one unit for purchase and stock.
    expect(response.json()).toMatchObject({
      id: 214,
      purchaseToStockFactor: 1,
      purchaseUnitId: 303,
      stockUnitId: 303,
    });
  });

  it('answers the Grocy refused problem when Grocy refuses the factor', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 302, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '212' };
    const conversions = [
      conversionRow({
        factor: 1,
        from_qu_id: 302,
        id: 431,
        product_id: 212,
        to_qu_id: 303,
      }),
    ];
    const refusal: components['schemas']['Error400'] = {
      error_message:
        'SQLSTATE[23000]: Integrity constraint violation: 19 QU conversion already exists',
    };
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(`${GROCY_URLS.conversions}/431`, () =>
        HttpResponse.json(refusal, { status: 400 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Heinz Beanz 4 x 415 g',
        purchaseToStockFactor: 4,
        purchaseUnitId: 302,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a 422 when Grocy refuses with a 400.
    expect(response.statusCode).toBe(422);
    // Source: spec #88, the type /problems/grocy-refused with the Grocy message.
    expect(response.json()).toMatchObject({
      grocy: {
        message:
          'SQLSTATE[23000]: Integrity constraint violation: 19 QU conversion already exists',
        status: 400,
      },
      instance: '/products',
      status: 422,
      type: '/problems/grocy-refused',
    });
  });
});
