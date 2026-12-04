import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { productRow } from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the product list', () => {
  it('lists every active product of the household', async () => {
    // Arrange
    // Grocy sends `null` for an empty description. The third product is not
    // active.
    const products = [
      productRow({
        active: 1,
        description: 'Soft drink',
        id: 201,
        name: 'Coca-Cola Original 330 ml',
      }),
      productRow({
        active: 1,
        description: null,
        id: 202,
        name: 'Philadelphia Original 150 g',
      }),
      productRow({
        active: 0,
        description: null,
        id: 203,
        name: 'Fanta Orange 330 ml',
      }),
    ];
    grocy.use(http.get(GROCY_URLS.products, answerRows(products)));
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: test suite plan step 4 and ADR 0014, the active rows as items.
    expect(response.json()).toStrictEqual({
      items: [
        {
          description: 'Soft drink',
          id: 201,
          name: 'Coca-Cola Original 330 ml',
        },
        { description: null, id: 202, name: 'Philadelphia Original 150 g' },
      ],
    });
  });

  it('lists no products for a household that has none', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.products, () => HttpResponse.json([])));
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ADR 0014, a list is the items envelope, also when empty.
    expect(response.json()).toStrictEqual({ items: [] });
  });

  it('reads the products with the API key of the household', async () => {
    // Arrange
    // Grocy answers 401 to a call that does not have the API key.
    grocy.use(
      http.get(GROCY_URLS.products, ({ request }) => {
        return request.headers.get('GROCY-API-KEY') === 'test'
          ? HttpResponse.json([])
          : HttpResponse.json(
              { error_message: 'Unauthorized' },
              { status: 401 },
            );
      }),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    // Source: ticket #42, the client sends the Grocy API key on each call.
    expect(response.statusCode).toBe(200);
  });

  it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
    // Arrange
    const failure: components['schemas']['Error500'] = {
      error_message: 'Database error',
    };
    grocy.use(
      http.get(GROCY_URLS.products, () =>
        HttpResponse.json(failure, { status: 500 }),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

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

  it('answers the Grocy unavailable problem when Grocy does not answer', async () => {
    // Arrange
    grocy.use(http.get(GROCY_URLS.products, () => HttpResponse.error()));
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    // Source: ADR 0014, a 502 when Grocy does not answer.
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

  it('refuses a query field with the validation problem', async () => {
    // Arrange
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products?name=Yoghurt',
    });

    // Assert
    // Source: ADR 0014, a 400 for a query that fails the schema.
    expect(response.statusCode).toBe(400);
    // Source: ADR 0014, an error has the type application/problem+json.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: ADR 0014, an unknown field is one entry "unknown field".
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });
});
