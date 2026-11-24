import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  locationRow,
  productGroupRow,
  quantityUnitRow,
  storeRow,
} from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the location list route', () => {
  it('lists every active location of the household', async () => {
    // Arrange
    // The third location is not active.
    const rows = [
      locationRow({ active: 1, id: 1, name: 'Pantry' }),
      locationRow({ active: 1, id: 2, name: 'Fridge' }),
      locationRow({ active: 0, id: 3, name: 'Garage' }),
    ];
    grocy.use(http.get(GROCY_URLS.locations, answerRows(rows)));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/locations',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { id: 1, name: 'Pantry' },
        { id: 2, name: 'Fridge' },
      ],
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.locations, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/locations',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/locations',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.locations, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/locations',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/locations',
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
      url: '/locations?name=Pantry',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/locations',
      status: 400,
      type: '/problems/validation',
    });
  });
});

describe('the store list route', () => {
  it('lists every active store of the household', async () => {
    // Arrange
    // The third store is not active.
    const rows = [
      storeRow({ active: 1, id: 1, name: 'Supermarket' }),
      storeRow({ active: 1, id: 2, name: 'Bakery' }),
      storeRow({ active: 0, id: 3, name: 'Kiosk' }),
    ];
    grocy.use(http.get(GROCY_URLS.stores, answerRows(rows)));
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/stores' });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { id: 1, name: 'Supermarket' },
        { id: 2, name: 'Bakery' },
      ],
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.stores, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/stores' });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/stores',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.stores, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/stores' });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/stores',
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
      url: '/stores?name=Supermarket',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/stores',
      status: 400,
      type: '/problems/validation',
    });
  });
});

describe('the product group list route', () => {
  it('lists every active product group of the household', async () => {
    // Arrange
    // The third product group is not active.
    const rows = [
      productGroupRow({ active: 1, id: 1, name: 'Drinks' }),
      productGroupRow({ active: 1, id: 2, name: 'Dairy' }),
      productGroupRow({ active: 0, id: 3, name: 'Sweets' }),
    ];
    grocy.use(http.get(GROCY_URLS.productGroups, answerRows(rows)));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/product-groups',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { id: 1, name: 'Drinks' },
        { id: 2, name: 'Dairy' },
      ],
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.productGroups, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/product-groups',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/product-groups',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.productGroups, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/product-groups',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/product-groups',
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
      url: '/product-groups?name=Drinks',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/product-groups',
      status: 400,
      type: '/problems/validation',
    });
  });
});

describe('the quantity unit list route', () => {
  it('lists every active quantity unit of the household', async () => {
    // Arrange
    // The third quantity unit is not active.
    const rows = [
      quantityUnitRow({ active: 1, id: 1, name: 'Piece' }),
      quantityUnitRow({ active: 1, id: 2, name: 'Pack' }),
      quantityUnitRow({ active: 0, id: 3, name: 'Crate' }),
    ];
    grocy.use(http.get(GROCY_URLS.quantityUnits, answerRows(rows)));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-units',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { id: 1, name: 'Piece' },
        { id: 2, name: 'Pack' },
      ],
    });
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.quantityUnits, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-units',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      instance: '/quantity-units',
      status: 502,
      type: '/problems/grocy-unavailable',
    });
  });

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.quantityUnits, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/quantity-units',
    });

    // Assert
    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({
      instance: '/quantity-units',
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
      url: '/quantity-units?name=Piece',
    });

    // Assert
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toBe('application/problem+json');
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/quantity-units',
      status: 400,
      type: '/problems/validation',
    });
  });
});
