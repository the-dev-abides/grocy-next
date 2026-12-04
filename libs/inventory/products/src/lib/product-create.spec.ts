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
      productGroupRow({ active: 1, id: 103, name: 'Canned food' }),
    ];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 302, name: 'Pack' }),
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '212' };
    // The Grocy trigger made this conversion row for the new product.
    const conversions = [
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
      product: productRow({
        default_best_before_days: 540,
        default_consume_location_id: null,
        description: 'Baked beans in tomato sauce',
        disable_open: 0,
        enable_tare_weight_handling: 0,
        id: 212,
        location_id: 2,
        min_stock_amount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        picture_file_name: null,
        product_group_id: 103,
        qu_id_consume: 303,
        qu_id_purchase: 302,
        qu_id_stock: 303,
      }),
      qu_conversion_factor_purchase_to_stock: 4,
      stock_amount: 0,
    });
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 4,
        from_qu_id: 302,
        id: 741,
        product_id: 212,
        to_qu_id: 303,
      }),
      resolvedConversionRow({
        factor: 0.25,
        from_qu_id: 303,
        id: 742,
        product_id: 212,
        to_qu_id: 302,
      }),
    ];
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, () => HttpResponse.json(created)),
      http.get(GROCY_URLS.conversions, answerRows(conversions)),
      http.put(
        `${GROCY_URLS.conversions}/431`,
        () => new HttpResponse(null, { status: 204 }),
      ),
      http.get(`${GROCY_URLS.stockProducts}/212`, () =>
        HttpResponse.json(stored),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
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
        defaultDueDays: 540,
        description: 'Baked beans in tomato sauce',
        locationId: 2,
        minStockAmount: 2,
        name: 'Heinz Beanz 4 x 415 g',
        productGroupId: 103,
        purchaseToStockFactor: 4,
        purchaseUnitId: 302,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a create answers 201.
    expect(response.statusCode).toBe(201);
    // Source: ADR 0014, a create has a Location header with the path.
    expect(response.headers.location).toBe('/products/212');
    // Source: spec #88, the product resource; spec #140, the consume facts.
    expect(response.json()).toStrictEqual({
      canBeOpened: true,
      consumeLocationId: null,
      consumeUnitId: 303,
      conversions: [
        { factor: 4, fromQuantityUnitId: 302, toQuantityUnitId: 303 },
        { factor: 0.25, fromQuantityUnitId: 303, toQuantityUnitId: 302 },
      ],
      defaultDueDays: 540,
      description: 'Baked beans in tomato sauce',
      hasPicture: false,
      id: 212,
      isParent: false,
      locationId: 2,
      minStockAmount: 2,
      name: 'Heinz Beanz 4 x 415 g',
      productGroupId: 103,
      purchaseToStockFactor: 4,
      purchaseUnitId: 302,
      stockAmount: 0,
      stockEntries: [],
      stockUnitId: 303,
      subProductStockEntries: [],
      tareWeight: null,
    });
  });

  it('creates the product in Grocy with the fields of the short product form', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const productGroups = [
      productGroupRow({ active: 1, id: 103, name: 'Canned food' }),
    ];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
    const created: GrocyCreated = { created_object_id: '212' };
    const stored = productDetails({
      has_childs: false,
      product: productRow({ id: 212, name: 'Heinz Beanz 415 g' }),
    });
    // The body of the create of the product in Grocy, as the server sent it.
    const grocyCreate: { body?: unknown } = {};
    grocy.use(
      http.get(GROCY_URLS.locations, answerRows(locations)),
      http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
      http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      http.post(GROCY_URLS.products, async ({ request }) => {
        grocyCreate.body = await request.json();
        return HttpResponse.json(created);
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
        defaultDueDays: 540,
        description: 'Baked beans in tomato sauce',
        locationId: 2,
        minStockAmount: 2,
        name: 'Heinz Beanz 415 g',
        productGroupId: 103,
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a create answers 201.
    expect(response.statusCode).toBe(201);
    // Source: spec #88 and its Grocy research, the form fields in Grocy.
    expect(grocyCreate.body).toStrictEqual({
      default_best_before_days: 540,
      description: 'Baked beans in tomato sauce',
      location_id: 2,
      min_stock_amount: 2,
      name: 'Heinz Beanz 415 g',
      product_group_id: 103,
      qu_id_purchase: 303,
      qu_id_stock: 303,
    });
  });

  it('sends no description and no product group to Grocy for a form that has none', async () => {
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
      }),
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
    // Source: ADR 0014, an absent optional field in a POST body is unset.
    expect(grocyCreate.body).not.toHaveProperty('description');
    // Source: ADR 0014, an absent optional field in a POST body is unset.
    expect(grocyCreate.body).not.toHaveProperty('product_group_id');
  });

  it('answers the Grocy refused problem with the Grocy message when Grocy refuses the product', async () => {
    // Arrange
    const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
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
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a 422 when Grocy refuses with a 400.
    expect(response.statusCode).toBe(422);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the type /problems/grocy-refused with the Grocy message.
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
    const quantityUnits = [
      quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
    ];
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
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    // Source: ADR 0014, a 502 when Grocy answers 500.
    expect(response.statusCode).toBe(502);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the type of a 502; ADR 0014, instance is the path.
    expect(response.json()).toMatchObject({
      instance: '/products',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });
});
