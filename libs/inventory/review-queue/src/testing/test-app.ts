import type { DynamicModule, INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { NextApiModule } from '@grocy-next/shared-next-api';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';

import {
  AddConsumeTransferFields1794891600000,
  CreateNutritionFacts1794456000000,
  CreatePendingScan1794369600000,
  ReviewQueueModule,
  storedNutritionFactsSchema,
  storedPendingScanSchema,
} from '../index.ts';

// The shared setup of the tests of this library: the mock server for Grocy and Open Food Facts, the database, and the app of the test. This file is test code. Production code does not import it.

// The database of the test: SQLite in memory, with the entities and the
// migrations of this library. Each app gets a new database. The migrations run
// at the start of the app, as in the API app.
function testDatabase(): DynamicModule {
  return TypeOrmModule.forRoot({
    database: ':memory:',
    entities: [storedPendingScanSchema, storedNutritionFactsSchema],
    migrations: [
      CreatePendingScan1794369600000,
      CreateNutritionFacts1794456000000,
      AddConsumeTransferFields1794891600000,
    ],
    migrationsRun: true,
    synchronize: false,
    type: 'better-sqlite3',
  });
}

// The app of the test: the Next API conventions, the database, and the review
// queue library. The test reaches the routes through this module, as a
// consumer of the library does. The lookup provider sends this version in its
// user agent.
@Module({
  imports: [
    NextApiModule,
    testDatabase(),
    ReviewQueueModule.forRoot({ apiVersion: '0.0.0-test' }),
  ],
})
class TestAppModule {}

// The mock server answers the Grocy calls and the Open Food Facts calls inside
// the test process. It starts with `onUnhandledFrame: 'error'`, so a call that
// no test declared gets a network error and never reaches the real network.
export const mockServer = setupServer();

const GROCY_API = 'http://grocy.test/api';

// The addresses of the Grocy calls that the tests answer.
export const GROCY_URLS = {
  productByBarcode: `${GROCY_API}/stock/products/by-barcode/:barcode`,
} as const;

// The Open Facts base URL when `OPEN_FACTS_URL` is not set. ADR 0011 and
// `docs/development.md` give this address.
export const DEFAULT_OPEN_FACTS_URL = 'https://world.openfoodfacts.org';

// The address of the v3 product read below an Open Facts base URL. The mock
// matches the path only, so the query of the read does not matter.
export function openFactsProductUrl(baseUrl: string): string {
  return `${baseUrl}/api/v3/product/:code`;
}

// An Express app is a function that takes a request and a response.
function isRequestHandler(value: unknown): value is DispatchFunc {
  return typeof value === 'function';
}

// This function sets up the mock server and the app for one spec file. It
// returns the function that starts a new app for one test. The test sends
// each request to the Express handler of the app inside the process, with no
// port. A test sets the environment variables of the app with `vi.stubEnv` in
// its Arrange section, before it starts the app. The setup removes them after
// each test.
export function setUpTestApp(): () => Promise<DispatchFunc> {
  let app: INestApplication | undefined;

  // Each call that no test declared. The code reads the network error of
  // such a call as "the system does not answer", so the test continues. Thus
  // the check after each test fails the test when this list is not empty.
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    mockServer.listen({ onUnhandledFrame: 'error' });
    mockServer.events.on('request:unhandled', ({ request }) => {
      undeclaredCalls.push(`${request.method} ${request.url}`);
    });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
    mockServer.resetHandlers();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test made calls that it did not declare: ${calls.join(', ')}`,
      );
    }
  });

  afterAll(() => {
    mockServer.events.removeAllListeners();
    mockServer.close();
  });

  // With `abortOnError: false`, a start error fails the start with its
  // message.
  return async () => {
    const started = await NestFactory.create(TestAppModule, {
      abortOnError: false,
      logger: false,
    });
    app = started;
    await started.init();
    // The Express app is the request handler that `light-my-request` calls.
    // Nest types the instance as `any`, so the code checks it.
    const express: unknown = started.getHttpAdapter().getInstance();
    if (!isRequestHandler(express)) {
      throw new Error(
        'The HTTP adapter of the test app has no request handler.',
      );
    }
    return express;
  };
}
