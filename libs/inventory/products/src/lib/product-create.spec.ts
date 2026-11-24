import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  conversionRow,
  locationRow,
  productDetails,
  productGroupRow,
  productRow,
  quantityUnitRow,
  resolvedConversionRow,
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

describe('the product create', () => {
  it('answers the new product as Grocy stores it, with its path', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const productGroups = [
      productGroupRow({ active: 1, id: 3, name: 'Canned food' }),
    ];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 2, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 3, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '12' };
    // The Grocy trigger made this conversion row for the new product.
    const conversions = [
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
      product: productRow({
        default_best_before_days: 540,
        default_consume_location_id: null,
        description: 'Baked beans in tomato sauce',
        disable_open: 0,
        enable_tare_weight_handling: 0,
        id: 12,
        location_id: 2,
        min_stock_amount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        picture_file_name: null,
        product_group_id: 3,
        qu_id_consume: 3,
        qu_id_purchase: 2,
        qu_id_stock: 3,
      }),
      qu_conversion_factor_purchase_to_stock: 4,
      stock_amount: 0,
    });
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 4,
        from_qu_id: 2,
        id: 41,
        product_id: 12,
        to_qu_id: 3,
      }),
      resolvedConversionRow({
        factor: 0.25,
        from_qu_id: 3,
        id: 42,
        product_id: 12,
        to_qu_id: 2,
      }),
    ];
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(
        `${GROCY_URLS.conversions}/31`,
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.get(`${GROCY_URLS.stockProducts}/12`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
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
        defaultDueDays: 540,
        description: 'Baked beans in tomato sauce',
        locationId: 2,
        minStockAmount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        productGroupId: 3,
        purchaseToStockFactor: 4,
        purchaseUnitId: 2,
        stockUnitId: 3,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(201);
    expect(response.headers.location).toBe('/products/12');
    expect(response.json()).toStrictEqual({
      canBeOpened: true,
      consumeLocationId: null,
      consumeUnitId: 3,
      conversions: [
        { factor: 4, fromQuantityUnitId: 2, toQuantityUnitId: 3 },
        { factor: 0.25, fromQuantityUnitId: 3, toQuantityUnitId: 2 },
      ],
      defaultDueDays: 540,
      description: 'Baked beans in tomato sauce',
      hasPicture: false,
      id: 12,
      isParent: false,
      locationId: 2,
      minStockAmount: 2,
      name: 'Heinz Beanz 4 x 415 g',
      productGroupId: 3,
      purchaseToStockFactor: 4,
      purchaseUnitId: 2,
      stockAmount: 0,
      stockEntries: [],
      stockUnitId: 3,
      subProductStockEntries: [],
      tareWeight: null,
    });
  });

  it('creates the product in Grocy with the fields of the short product form', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const productGroups = [
      productGroupRow({ active: 1, id: 3, name: 'Canned food' }),
    ];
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
    const stored = productDetails({
      has_childs: false,
      product: productRow({ id: 12, name: 'Heinz Beanz 4 x 415 g' }),
    });
    // The create of the product in Grocy, as the server sent it.
    const grocyCreate: { body?: unknown; method?: string; url?: string } = {};
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, async ({ request }) => {
        grocyCreate.body = await request.json();
        grocyCreate.method = request.method;
        grocyCreate.url = request.url;
        return HttpResponse.json(created);
      }),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(
        `${GROCY_URLS.conversions}/31`,
        () => new HttpResponse(null, { status: 204 }),
      ),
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
        defaultDueDays: 540,
        description: 'Baked beans in tomato sauce',
        locationId: 2,
        minStockAmount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        productGroupId: 3,
        purchaseToStockFactor: 4,
        purchaseUnitId: 2,
        stockUnitId: 3,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(201);
    expect(grocyCreate).toStrictEqual({
      body: {
        default_best_before_days: 540,
        description: 'Baked beans in tomato sauce',
        location_id: 2,
        min_stock_amount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        product_group_id: 3,
        qu_id_purchase: 2,
        qu_id_stock: 3,
      },
      method: 'POST',
      url: 'http://grocy.test/api/objects/products',
    });
  });

  it('sends no description and no product group to Grocy for a form that has none', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [quantityUnitRow({ active: 1, id: 3, name: 'Can' })];
    const created: GrocyCreated = { created_object_id: '14' };
    const stored = productDetails({
      has_childs: false,
      product: productRow({ id: 14, name: 'Heinz Cream of Tomato Soup 400 g' }),
    });
    // The body of the create of the product in Grocy, as the server sent it.
    const grocyCreate: { body?: unknown } = {};
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, async ({ request }) => {
        grocyCreate.body = await request.json();
        return HttpResponse.json(created);
      }),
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
    // An absent field of the form is unset. The Grocy default of the due
    // days and of the minimum stock amount is 0.
    expect(response.statusCode).toBe(201);
    expect(grocyCreate.body).toStrictEqual({
      default_best_before_days: 0,
      location_id: 2,
      min_stock_amount: 0,
      name: 'Heinz Cream of Tomato Soup 400 g',
      qu_id_purchase: 3,
      qu_id_stock: 3,
    });
  });

  it('answers the Grocy refused problem with the Grocy message when Grocy refuses the product', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [quantityUnitRow({ active: 1, id: 3, name: 'Can' })];
    // Grocy answers 400 to a second product with the same name.
    const refusal: components['schemas']['Error400'] = {
      error_message:
        'SQLSTATE[23000]: Integrity constraint violation: 19 UNIQUE constraint failed: products.name',
    };
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () =>
        HttpResponse.json(refusal, { status: 400 }),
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
    expect(response.statusCode).toBe(422);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      detail:
        'SQLSTATE[23000]: Integrity constraint violation: 19 UNIQUE constraint failed: products.name',
      grocy: {
        message:
          'SQLSTATE[23000]: Integrity constraint violation: 19 UNIQUE constraint failed: products.name',
        status: 400,
      },
      instance: '/products',
      status: 422,
      type: '/problems/grocy-refused',
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500 to the create', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [quantityUnitRow({ active: 1, id: 3, name: 'Can' })];
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () =>
        HttpResponse.json(failure, { status: 500 }),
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
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/products',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer the create', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [quantityUnitRow({ active: 1, id: 3, name: 'Can' })];
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows([])),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.error()),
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
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/products',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });
});
