import { inject } from 'light-my-request';
import { describe, expect, it } from 'vitest';

import { setUpTestApp } from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the validation of the product create', () => {
  it('refuses an unknown field of the form with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        brand: 'Heinz',
        locationId: 2,
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'brand' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });

  it.each([
    { field: 'name' },
    { field: 'locationId' },
    { field: 'stockUnitId' },
    { field: 'purchaseUnitId' },
  ])(
    'refuses a form with no $field with the validation problem',
    async ({ field }) => {
      // Arrange
      const form: Record<string, unknown> = {
        locationId: 2,
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 303,
        stockUnitId: 303,
      };
      const express = await startApp();

      // Act
      const response = await inject(express, {
        method: 'POST',
        payload: { ...form, [field]: undefined },
        url: '/products',
      });

      // Assert
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        errors: [{ path: field }],
        instance: '/products',
        status: 400,
        type: '/problems/validation',
      });
    },
  );

  it('refuses a location id that is not an integer with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2.5,
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ path: 'locationId' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });

  it('refuses a minimum stock amount in a string with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'POST',
      payload: {
        locationId: 2,
        minStockAmount: '2',
        name: 'Heinz Cream of Tomato Soup 400 g',
        purchaseUnitId: 303,
        stockUnitId: 303,
      },
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ path: 'minStockAmount' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });

  it('refuses a body that is not JSON with the not-JSON problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      headers: { 'content-type': 'text/plain' },
      method: 'POST',
      payload: 'Heinz Cream of Tomato Soup 400 g',
      url: '/products',
    });

    // Assert
    expect(response.statusCode).toBe(415);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/products',
      status: 415,
      type: '/problems/not-json',
    });
  });

  it('refuses a query field with the validation problem', async () => {
    // Arrange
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
      url: '/products?scan=7',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'scan' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });
});
