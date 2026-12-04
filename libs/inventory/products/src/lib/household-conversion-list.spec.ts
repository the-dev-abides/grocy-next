import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { conversionRow } from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the household quantity unit conversion list route', () => {
  it('lists every household conversion and no conversion of a product', async () => {
    // Arrange
    // The third row is a conversion of the product 201.
    const rows = [
      conversionRow({
        factor: 1000,
        from_qu_id: 304,
        id: 407,
        product_id: null,
        to_qu_id: 305,
      }),
      conversionRow({
        factor: 0.001,
        from_qu_id: 305,
        id: 408,
        product_id: null,
        to_qu_id: 304,
      }),
      conversionRow({
        factor: 6,
        from_qu_id: 302,
        id: 409,
        product_id: 201,
        to_qu_id: 303,
      }),
    ];
    grocy.use(http.get(GROCY_URLS.conversions, answerRows(rows)));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-unit-conversions',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ticket #110, the conversions with no product, in three fields.
    expect(response.json()).toStrictEqual({
      items: [
        { factor: 1000, fromQuantityUnitId: 304, toQuantityUnitId: 305 },
        { factor: 0.001, fromQuantityUnitId: 305, toQuantityUnitId: 304 },
      ],
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.conversions, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-unit-conversions',
    });

    // Assert
    // Source: ADR 0014, a 502 when Grocy answers 500.
    expect(response.statusCode).toBe(502);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: spec #88, the type of a 502; ADR 0014, instance is the path.
    expect(response.json()).toMatchObject({
      instance: '/quantity-unit-conversions',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('refuses a query field with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-unit-conversions?productId=201',
    });

    // Assert
    // Source: ADR 0014, a 400 for a query that fails the schema.
    expect(response.statusCode).toBe(400);
    // Source: ADR 0014, an unknown field is one entry "unknown field".
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'productId' }],
      instance: '/quantity-unit-conversions',
      status: 400,
      type: '/problems/validation',
    });
  });
});
