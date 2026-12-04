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
        id: 201,
        location_id: 2,
        min_stock_amount: 6,
        name: 'Coca-Cola Original 330 ml',
        picture_file_name: null,
        product_group_id: 104,
        qu_id_consume: 303,
        qu_id_purchase: 302,
        qu_id_stock: 303,
      }),
      qu_conversion_factor_purchase_to_stock: 6,
      stock_amount: 8,
    });
    const stockEntries = [
      stockEntryRow({
        amount: 8,
        best_before_date: '2027-03-31',
        id: 511,
        location_id: 2,
        open: 0,
        product_id: 201,
        purchased_date: '2026-11-02',
        stock_id: '69131a2b3c84c',
      }),
    ];
    // The last row is a resolved conversion of a different product.
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 6,
        from_qu_id: 302,
        id: 741,
        product_id: 201,
        to_qu_id: 303,
      }),
      resolvedConversionRow({
        factor: 0.5,
        from_qu_id: 303,
        id: 742,
        product_id: 201,
        to_qu_id: 305,
      }),
      resolvedConversionRow({
        factor: 4,
        from_qu_id: 302,
        id: 743,
        product_id: 212,
        to_qu_id: 303,
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/201`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
      http.get(
        `${GROCY_URLS.stockProducts}/201/entries`,
        answerStockEntries(201, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/201',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, the product resource; spec #140, the consume facts.
    expect(response.json()).toStrictEqual({
      canBeOpened: true,
      consumeLocationId: 3,
      consumeUnitId: 303,
      conversions: [
        { factor: 6, fromQuantityUnitId: 302, toQuantityUnitId: 303 },
        { factor: 0.5, fromQuantityUnitId: 303, toQuantityUnitId: 305 },
      ],
      defaultDueDays: 180,
      description: 'Soft drink',
      hasPicture: false,
      id: 201,
      isParent: false,
      locationId: 2,
      minStockAmount: 6,
      name: 'Coca-Cola Original 330 ml',
      productGroupId: 104,
      purchaseToStockFactor: 6,
      purchaseUnitId: 302,
      stockAmount: 8,
      stockEntries: [
        {
          amount: 8,
          dueDate: '2027-03-31',
          id: 511,
          locationId: 2,
          open: false,
          purchasedDate: '2026-11-02',
          stockId: '69131a2b3c84c',
        },
      ],
      stockUnitId: 303,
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
        id: 202,
        name: 'Philadelphia Original 150 g',
        product_group_id: null,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        best_before_date: null,
        id: 515,
        location_id: null,
        product_id: 202,
        purchased_date: null,
        stock_id: '69131a2b3c901',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/202`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/202/entries`,
        answerStockEntries(202, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/202',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ADR 0014, an unset optional field is null.
    expect(response.json()).toMatchObject({
      consumeLocationId: null,
      description: null,
      productGroupId: null,
      stockEntries: [
        { dueDate: null, id: 515, locationId: null, purchasedDate: null },
      ],
    });
  });

  it('gives the stock entries in the consume order of Grocy, with the open state', async () => {
    // Arrange
    // Grocy sends the stock entries in its consume order: the open stock
    // entry first, then the earliest due date.
    const details = productDetails({
      has_childs: false,
      product: productRow({ id: 201, name: 'Coca-Cola Original 330 ml' }),
    });
    const stockEntries = [
      stockEntryRow({
        best_before_date: '2027-05-31',
        id: 514,
        open: 1,
        product_id: 201,
        stock_id: '69131a2b3c8f2',
      }),
      stockEntryRow({
        best_before_date: '2027-01-31',
        id: 512,
        open: 0,
        product_id: 201,
        stock_id: '69131a2b3c8a7',
      }),
      stockEntryRow({
        best_before_date: '2027-03-31',
        id: 511,
        open: 0,
        product_id: 201,
        stock_id: '69131a2b3c84c',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/201`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/201/entries`,
        answerStockEntries(201, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/201',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, the stock entries in the Grocy consume order.
    expect(response.json()).toMatchObject({
      stockEntries: [
        { dueDate: '2027-05-31', id: 514, open: true },
        { dueDate: '2027-01-31', id: 512, open: false },
        { dueDate: '2027-03-31', id: 511, open: false },
      ],
    });
  });

  it('gives the tare weight of a product with tare weight handling', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        enable_tare_weight_handling: 1,
        id: 207,
        name: 'Barilla Penne Rigate 500 g',
        tare_weight: 0.25,
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/207`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/207/entries`,
        answerStockEntries(207, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/207',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, the tare weight when tare weight handling is on.
    expect(response.json()).toMatchObject({ tareWeight: 0.25 });
  });

  it('gives no tare weight for a product with tare weight handling off', async () => {
    // Arrange
    // Grocy keeps the tare weight of the product when the handling is off.
    const details = productDetails({
      has_childs: false,
      product: productRow({
        enable_tare_weight_handling: 0,
        id: 207,
        name: 'Barilla Penne Rigate 500 g',
        tare_weight: 0.25,
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/207`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/207/entries`,
        answerStockEntries(207, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/207',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, null when tare weight handling is off.
    expect(response.json()).toMatchObject({ tareWeight: null });
  });

  it('shows that a product has a picture', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        id: 201,
        name: 'Coca-Cola Original 330 ml',
        picture_file_name: 'coca-cola-original-330-ml.jpg',
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/201`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/201/entries`,
        answerStockEntries(201, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/201',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, the picture flag.
    expect(response.json()).toMatchObject({ hasPicture: true });
  });

  it('shows that a product with the Grocy setting "cannot be opened" cannot be opened', async () => {
    // Arrange
    const details = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 1,
        id: 202,
        name: 'Philadelphia Original 150 g',
      }),
    });
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/202`, () =>
        HttpResponse.json(details),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/202/entries`,
        answerStockEntries(202, []),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/202',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ADR 0017, a product with "cannot be opened" gets no open.
    expect(response.json()).toMatchObject({ canBeOpened: false });
  });

  it('answers the not-found problem for an id that names no product', async () => {
    // Arrange
    // Grocy answers 400 to the read of an unknown product.
    const refusal: components['schemas']['Error400'] = {
      error_message: 'Product does not exist or is inactive',
    };
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/299`, () =>
        HttpResponse.json(refusal, { status: 400 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/299',
    });

    // Assert
    // Source: ADR 0014, a 404 for an id in the path that names nothing.
    expect(response.statusCode).toBe(404);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the type /problems/not-found.
    expect(response.json()).toMatchObject({
      instance: '/products/299',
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
    // Source: ADR 0014, a 400 for a path id that fails the schema.
    expect(response.statusCode).toBe(400);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the validation problem with one entry per failure.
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
      url: '/products/201?stock=full',
    });

    // Assert
    // Source: ADR 0014, a 400 for a query that fails the schema.
    expect(response.statusCode).toBe(400);
    // Source: ADR 0014, an unknown field is one entry "unknown field".
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'stock' }],
      instance: '/products/201',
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
      http.get(`${GROCY_URLS.stockProducts}/201`, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/201',
    });

    // Assert
    // Source: ADR 0014, a 502 when Grocy answers 500.
    expect(response.statusCode).toBe(502);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the type of a 502; ADR 0014, instance is the path.
    expect(response.json()).toMatchObject({
      instance: '/products/201',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });
});
