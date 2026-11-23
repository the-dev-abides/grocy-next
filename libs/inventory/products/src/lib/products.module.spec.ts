import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { NextApiModule } from '@grocy-next/shared-next-api';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ProductsModule } from '../index.ts';

// The app of the test: the Next API conventions and the Products library.
// The test reaches the product routes through this module, as a consumer of
// the library does.
@Module({ imports: [NextApiModule, ProductsModule] })
class TestAppModule {}

// The Grocy mock answers the Grocy calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a Grocy call that no test declared
// gets a network error and never reaches the real network.
const grocy = setupServer();

describe('the product routes', () => {
  let app: INestApplication | undefined;

  beforeAll(() => {
    grocy.listen({ onUnhandledFrame: 'error' });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    grocy.resetHandlers();
  });

  afterAll(() => {
    grocy.close();
  });

  // A new app for each test. The test sends each request to the Express
  // handler of the app inside the process, with no port. With
  // `abortOnError: false`, a start error fails the test with its message.
  async function startApp(): Promise<DispatchFunc> {
    app = await NestFactory.create(TestAppModule, {
      abortOnError: false,
      logger: false,
    });
    await app.init();
    // The Express app is the request handler that `light-my-request` calls.
    // Nest types the instance as `any`.
    return app.getHttpAdapter().getInstance() as DispatchFunc;
  }

  it('lists every active product of the household', async () => {
    // Arrange
    // The rows are as Grocy sends them. Grocy sends `null` for an empty
    // description. The third product is not active.
    const products = [
      {
        active: 1,
        description: 'Soft drink',
        id: 1,
        name: 'Coca-Cola Original 330 ml',
      },
      {
        active: 1,
        description: null,
        id: 2,
        name: 'Philadelphia Original 150 g',
      },
      { active: 0, description: null, id: 3, name: 'Fanta Orange 330 ml' },
    ];
    // The mock filters the rows as Grocy does for `query[]=active=1`.
    grocy.use(
      http.get('http://grocy.test/api/objects/products', ({ request }) => {
        const url = new URL(request.url);
        const filters = url.searchParams.getAll('query[]');
        return HttpResponse.json(
          filters.includes('active=1')
            ? products.filter((product) => product.active === 1)
            : products,
        );
      }),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { description: 'Soft drink', id: 1, name: 'Coca-Cola Original 330 ml' },
        { description: null, id: 2, name: 'Philadelphia Original 150 g' },
      ],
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
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      errors: [{ message: 'unknown field', path: 'name' }],
      instance: '/products',
      status: 400,
      type: '/problems/validation',
    });
  });
});
