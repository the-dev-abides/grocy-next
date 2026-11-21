import type { components } from '@grocy-next/shared-grocy-api';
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
// with `onUnhandledRequest: 'error'`, so a Grocy call that no test declared
// fails the test.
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
  // handler of the app inside the process, with no port.
  async function startApp(): Promise<DispatchFunc> {
    app = await NestFactory.create(TestAppModule, { logger: false });
    await app.init();
    // The Express app is the request handler that `light-my-request` calls.
    // Nest types the instance as `any`.
    return app.getHttpAdapter().getInstance() as DispatchFunc;
  }

  it('lists every active product of the household', async () => {
    // Arrange
    // Each row has the type of the Grocy products endpoint, from the
    // generated Grocy types. The type check finds a row that differs from the
    // Grocy API.
    const products: components['schemas']['Product'][] = [
      {
        default_best_before_days: 0,
        default_best_before_days_after_open: 0,
        description: 'Soft drink',
        id: 1,
        min_stock_amount: 0,
        name: 'Coca-Cola Original 330 ml',
      },
      {
        default_best_before_days: 0,
        default_best_before_days_after_open: 0,
        description: 'Cream cheese',
        id: 2,
        min_stock_amount: 0,
        name: 'Philadelphia Original 150 g',
      },
    ];
    grocy.use(
      http.get('http://grocy.test/api/objects/products', () =>
        HttpResponse.json(products),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, { method: 'GET', url: '/products' });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      items: [
        { description: 'Soft drink', id: 1, name: 'Coca-Cola Original 330 ml' },
        {
          description: 'Cream cheese',
          id: 2,
          name: 'Philadelphia Original 150 g',
        },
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
