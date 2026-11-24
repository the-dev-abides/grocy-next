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
    // The third row is a conversion of the product 1.
    const rows = [
      conversionRow({
        factor: 1000,
        from_qu_id: 4,
        id: 7,
        product_id: null,
        to_qu_id: 5,
      }),
      conversionRow({
        factor: 0.001,
        from_qu_id: 5,
        id: 8,
        product_id: null,
        to_qu_id: 4,
      }),
      conversionRow({
        factor: 6,
        from_qu_id: 2,
        id: 9,
        product_id: 1,
        to_qu_id: 3,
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
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { factor: 1000, fromQuantityUnitId: 4, toQuantityUnitId: 5 },
        { factor: 0.001, fromQuantityUnitId: 5, toQuantityUnitId: 4 },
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
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/quantity-unit-conversions',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.conversions, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-unit-conversions',
    });

    // Assert
    expect(response.statusCode).toBe(502);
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
      url: '/quantity-unit-conversions?productId=1',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'productId' }],
      instance: '/quantity-unit-conversions',
      status: 400,
      type: '/problems/validation',
    });
  });
});
