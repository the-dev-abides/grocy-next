import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  productDetails,
  productRow,
  resolvedConversionRow,
  stockEntryRow,
} from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  answerStockEntries,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the product read', () => {
  it('reads one product with its fields, its own stock, and its conversions', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        default_best_before_days: 180,
        default_consume_location_id: 3,
        description: 'Soft drink',
        disable_open: 0,
        enable_tare_weight_handling: 0,
        id: 1,
        location_id: 2,
        min_stock_amount: 6,
        name: 'Coca-Cola Original 330 ml',
        picture_file_name: null,
        product_group_id: 4,
        qu_id_consume: 3,
        qu_id_purchase: 2,
        qu_id_stock: 3,
      }),
      qu_conversion_factor_purchase_to_stock: 6,
      stock_amount: 8,
    });
    const stockEntries = [
      stockEntryRow({
        amount: 8,
        best_before_date: '2027-03-31',
        id: 11,
        location_id: 2,
        open: 0,
        product_id: 1,
        purchased_date: '2026-11-02',
        stock_id: '69131a2b3c84c',
      }),
    ];
    // The last row is a resolved conversion of a different product.
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 6,
        from_qu_id: 2,
        id: 41,
        product_id: 1,
        to_qu_id: 3,
      }),
      resolvedConversionRow({
        factor: 0.5,
        from_qu_id: 3,
        id: 42,
        product_id: 1,
        to_qu_id: 5,
      }),
      resolvedConversionRow({
        factor: 4,
        from_qu_id: 2,
        id: 43,
        product_id: 12,
        to_qu_id: 3,
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/1`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
      http.get(
        `${GROCY_URLS.stockProducts}/1/entries`,
        answerStockEntries(1, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      canBeOpened: true,
      consumeLocationId: 3,
      consumeUnitId: 3,
      conversions: [
        { factor: 6, fromQuantityUnitId: 2, toQuantityUnitId: 3 },
        { factor: 0.5, fromQuantityUnitId: 3, toQuantityUnitId: 5 },
      ],
      defaultDueDays: 180,
      description: 'Soft drink',
      hasPicture: false,
      id: 1,
      isParent: false,
      locationId: 2,
      minStockAmount: 6,
      name: 'Coca-Cola Original 330 ml',
      productGroupId: 4,
      purchaseToStockFactor: 6,
      purchaseUnitId: 2,
      stockAmount: 8,
      stockEntries: [
        {
          amount: 8,
          dueDate: '2027-03-31',
          id: 11,
          locationId: 2,
          open: false,
          purchasedDate: '2026-11-02',
          stockId: '69131a2b3c84c',
        },
      ],
      stockUnitId: 3,
      subProductStockEntries: [],
      tareWeight: null,
    });
  });

  it('gives null for each optional field that Grocy has no value for', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        default_consume_location_id: null,
        description: null,
        id: 2,
        name: 'Philadelphia Original 150 g',
        product_group_id: null,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        best_before_date: null,
        id: 15,
        location_id: null,
        product_id: 2,
        purchased_date: null,
        stock_id: '69131a2b3c901',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/2`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/2/entries`,
        answerStockEntries(2, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/2',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      consumeLocationId: null,
      description: null,
      productGroupId: null,
      stockEntries: [
        { dueDate: null, id: 15, locationId: null, purchasedDate: null },
      ],
    });
  });

  it('gives the stock entries in the consume order of Grocy, with the open state', async () => {
    // Arrange
    // Grocy sends the stock entries in its consume order: the open stock
    // entry first, then the earliest due date.
    const details = productDetails({
      has_childs: false,
      product: productRow({ id: 1, name: 'Coca-Cola Original 330 ml' }),
    });
    const stockEntries = [
      stockEntryRow({
        best_before_date: '2027-05-31',
        id: 14,
        open: 1,
        product_id: 1,
        stock_id: '69131a2b3c8f2',
      }),
      stockEntryRow({
        best_before_date: '2027-01-31',
        id: 12,
        open: 0,
        product_id: 1,
        stock_id: '69131a2b3c8a7',
      }),
      stockEntryRow({
        best_before_date: '2027-03-31',
        id: 11,
        open: 0,
        product_id: 1,
        stock_id: '69131a2b3c84c',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/1`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/1/entries`,
        answerStockEntries(1, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      stockEntries: [
        { dueDate: '2027-05-31', id: 14, open: true },
        { dueDate: '2027-01-31', id: 12, open: false },
        { dueDate: '2027-03-31', id: 11, open: false },
      ],
    });
  });

  it('gives the tare weight of a product with tare weight handling', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        enable_tare_weight_handling: 1,
        id: 7,
        name: 'Barilla Penne Rigate 500 g',
        tare_weight: 0.25,
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/7`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/7/entries`,
        answerStockEntries(7, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/7',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tareWeight: 0.25 });
  });

  it('gives no tare weight for a product with tare weight handling off', async () => {
    // Arrange
    // Grocy keeps the tare weight of the product when the handling is off.
    const details = productDetails({
      has_childs: false,
      product: productRow({
        enable_tare_weight_handling: 0,
        id: 7,
        name: 'Barilla Penne Rigate 500 g',
        tare_weight: 0.25,
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/7`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/7/entries`,
        answerStockEntries(7, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/7',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ tareWeight: null });
  });

  it('shows that a product has a picture', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        id: 1,
        name: 'Coca-Cola Original 330 ml',
        picture_file_name: 'coca-cola-original-330-ml.jpg',
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/1`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/1/entries`,
        answerStockEntries(1, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ hasPicture: true });
  });

  it('shows that a product with the Grocy setting "cannot be opened" cannot be opened', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 1,
        id: 2,
        name: 'Philadelphia Original 150 g',
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/2`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/2/entries`,
        answerStockEntries(2, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/2',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ canBeOpened: false });
  });

  it('answers the not-found problem for an id that names no product', async () => {
    // Arrange
    // Grocy answers 400 to the read of an unknown product.
    const refusal: components['schemas']['Error400'] = {
      error_message: 'Product does not exist or is inactive',
    };
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/99`, () =>
        HttpResponse.json(refusal, { status: 400 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/99',
    });

    // Assert
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/products/99',
      status: 404,
      type: '/problems/not-found',
    });
  });

  it('refuses an id that is not a number with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/cola',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ path: 'id' }],
      instance: '/products/cola',
      status: 400,
      type: '/problems/validation',
    });
  });

  it('refuses a query field with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1?stock=full',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'stock' }],
      instance: '/products/1',
      status: 400,
      type: '/problems/validation',
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/1`, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/products/1',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/1`, () => HttpResponse.error()),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/1',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/products/1',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });
});
