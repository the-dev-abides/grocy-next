import type { components } from '@grocy-next/shared-grocy-api';
import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { NextApiModule } from '@grocy-next/shared-next-api';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { ProductsModule } from '../index.ts';

// The shared setup of the tests of this library: the Grocy mock and the app of the test. This file is test code. Production code does not import it.

// The app of the test: the Next API conventions and the Products library.
// The test reaches the routes through this module, as a consumer of the
// library does.
@Module({ imports: [NextApiModule, ProductsModule] })
class TestAppModule {}

// The Grocy mock answers the Grocy calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a Grocy call that no test declared
// gets a network error and never reaches the real network.
export const grocy = setupServer();

const GROCY_API = 'http://grocy.test/api';

// The addresses of the Grocy calls that the tests answer.
export const GROCY_URLS = {
  conversions: `${GROCY_API}/objects/quantity_unit_conversions`,
  locations: `${GROCY_API}/objects/locations`,
  productGroups: `${GROCY_API}/objects/product_groups`,
  products: `${GROCY_API}/objects/products`,
  quantityUnits: `${GROCY_API}/objects/quantity_units`,
  resolvedConversions: `${GROCY_API}/objects/quantity_unit_conversions_resolved`,
  stockProducts: `${GROCY_API}/stock/products`,
  stores: `${GROCY_API}/objects/shopping_locations`,
} as const;

// An Express app is a function that takes a request and a response.
function isRequestHandler(value: unknown): value is DispatchFunc {
  return typeof value === 'function';
}

// This function sets up the Grocy mock and the app for one spec file. It
// returns the function that starts a new app for one test. The test sends
// each request to the Express handler of the app inside the process, with no
// port.
export function setUpTestApp(): () => Promise<DispatchFunc> {
  let app: INestApplication | undefined;

  // Each Grocy call that no test declared. The code reads the network error
  // of such a call as "Grocy does not answer", so the test continues. Thus
  // the check after each test fails the test when this list is not empty.
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    grocy.listen({ onUnhandledFrame: 'error' });
    grocy.events.on('request:unhandled', ({ request }) => {
      undeclaredCalls.push(`${request.method} ${request.url}`);
    });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    grocy.resetHandlers();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test made Grocy calls that it did not declare: ${calls.join(', ')}`,
      );
    }
  });

  afterAll(() => {
    grocy.events.removeAllListeners();
    grocy.close();
  });

  // With `abortOnError: false`, a start error fails the test with its
  // message.
  return async () => {
    app = await NestFactory.create(TestAppModule, {
      abortOnError: false,
      logger: false,
    });
    await app.init();
    // The Express app is the request handler that `light-my-request` calls.
    // Nest types the instance as `any`, so the code checks it.
    const express: unknown = app.getHttpAdapter().getInstance();
    if (!isRequestHandler(express)) {
      throw new Error(
        'The HTTP adapter of the test app has no request handler.',
      );
    }
    return express;
  };
}

// The mock filters the rows as the Grocy objects endpoint does. Each
// `query[]` value is one condition of the form `field=value`. Grocy sends
// only the rows that match every condition.
export function answerRows(rows: readonly object[]) {
  return ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const conditions = url.searchParams.getAll('query[]');
    return HttpResponse.json(
      rows.filter((row) => {
        return conditions.every((condition) => {
          const [field = '', value] = condition.split('=', 2);
          return String(Reflect.get(row, field)) === value;
        });
      }),
    );
  };
}

// The mock answers the stock entries of one product as Grocy does. Grocy
// sends the stock entries of the sub-products only for
// `include_sub_products=true`.
export function answerStockEntries(
  productId: number,
  entries: readonly components['schemas']['StockNextUseEntry'][],
) {
  return ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    return HttpResponse.json(
      url.searchParams.get('include_sub_products') === 'true'
        ? entries
        : entries.filter((entry) => entry.product_id === productId),
    );
  };
}
