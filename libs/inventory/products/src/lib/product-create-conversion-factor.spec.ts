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
      quantityUnitRow({ active: 1, id: 2, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 3, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '12' };
    // The Grocy trigger made the row 31 for the new product, from the
    // purchase unit to the stock unit. The row 30 is a row of a different
    // product.
    const conversions = [
      conversionRow({
        factor: 6,
        from_qu_id: 2,
        id: 30,
        product_id: 11,
        to_qu_id: 3,
      }),
      conversionRow({
        factor: 1,
        from_qu_id: 2,
        id: 31,
        product_id: 12,
        to_qu_id: 3,
      }),
    ];
    const stored = productDetails({
      has_childs: false,
      product: productRow({ id: 12, name: 'Heinz Beanz 4 x 415 g' }),
    });
    // The change of the conversion row in Grocy, as the server sent it.
    const grocyChange: { body?: unknown; method?: string; url?: string } = {};
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(`${GROCY_URLS.conversions}/:id`, async ({ request }) => {
        grocyChange.body = await request.json();
        grocyChange.method = request.method;
        grocyChange.url = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${GROCY_URLS.stockProducts}/12`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/12/entries`,
        answerStockEntries(12, []),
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
        purchaseUnitId: 2,
        stockUnitId: 3,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(201);
    expect(grocyChange).toStrictEqual({
      body: { factor: 4 },
      method: 'PUT',
      url: 'http://grocy.test/api/objects/quantity_unit_conversions/31',
    });
  });

  it('writes no product conversion when a household conversion resolves the two units', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 4, name: 'Kilogram' }),
      quantityUnitRow({ active: 1, id: 5, name: 'Gram' }),
    ];
    const created: GrocyCreated = { created_object_id: '13' };
    // The household has the conversion from Kilogram to Gram. Thus the Grocy
    // trigger made no conversion row for the new product.
    const conversions = [
      conversionRow({
        factor: 1000,
        from_qu_id: 4,
        id: 7,
        product_id: null,
        to_qu_id: 5,
      }),
    ];
    const stored = productDetails({
      has_childs: false,
      product: productRow({
        id: 13,
        name: 'Kirkland Signature Whole Grain Rolled Oats 4.45 kg',
        qu_id_purchase: 4,
        qu_id_stock: 5,
      }),
      qu_conversion_factor_purchase_to_stock: 1000,
    });
    // Each write to the conversions of Grocy, as the server sent it.
    const conversionWrites: string[] = [];
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.post(GROCY_URLS.conversions, ({ request }) => {
        conversionWrites.push(`${request.method} ${request.url}`);
        return HttpResponse.json({ created_object_id: '32' });
      }),
      http.put(`${GROCY_URLS.conversions}/:id`, ({ request }) => {
        conversionWrites.push(`${request.method} ${request.url}`);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${GROCY_URLS.stockProducts}/13`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/13/entries`,
        answerStockEntries(13, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Kirkland Signature Whole Grain Rolled Oats 4.45 kg',
        purchaseUnitId: 4,
        stockUnitId: 5,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ purchaseToStockFactor: 1000 });
    expect(conversionWrites).toStrictEqual([]);
  });

  it('creates a product whose purchase unit is the stock unit', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [quantityUnitRow({ active: 1, id: 3, name: 'Can' })];
    const created: GrocyCreated = { created_object_id: '14' };
    const stored = productDetails({
      has_childs: false,
      product: productRow({
        id: 14,
        name: 'Heinz Cream of Tomato Soup 400 g',
        qu_id_purchase: 3,
        qu_id_stock: 3,
      }),
      qu_conversion_factor_purchase_to_stock: 1,
    });
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(`${GROCY_URLS.stockProducts}/14`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/14/entries`,
        answerStockEntries(14, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 3,
        stockUnitId: 3,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      id: 14,
      purchaseToStockFactor: 1,
      purchaseUnitId: 3,
      stockUnitId: 3,
    });
  });

  it('answers the Grocy refused problem when Grocy refuses the factor', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 2, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 3, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '12' };
    const conversions = [
      conversionRow({
        factor: 1,
        from_qu_id: 2,
        id: 31,
        product_id: 12,
        to_qu_id: 3,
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
      http.put(`${GROCY_URLS.conversions}/31`, () =>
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
        purchaseUnitId: 2,
        stockUnitId: 3,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(422);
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
