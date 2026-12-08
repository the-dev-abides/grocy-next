import type { Repository } from 'typeorm';

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { DataSource } from 'typeorm';

import type { StoredNutritionFacts } from '../lib/storage/stored-nutrition-facts.ts';
import type { StoredPendingScan } from '../lib/storage/stored-pending-scan.ts';

import { LookupWorker } from '../lib/lookup/lookup-worker.ts';
import { storedNutritionFactsSchema } from '../lib/storage/stored-nutrition-facts.ts';
import { storedPendingScanSchema } from '../lib/storage/stored-pending-scan.ts';
import { compileReviewQueueModule } from './review-queue-test-module.ts';

// No real host has this name.
const OPEN_FACTS_URL = 'http://world.openfoodfacts.test';

// The URL of the fake Open Facts read of one code.
export function readUrlOf(code: string, baseUrl = OPEN_FACTS_URL): string {
  return `${baseUrl}/api/v3/product/${code}`;
}

// The answer of a read for a code that the service holds. As Open Facts does,
// the answer holds only the fields that the read names.
export function answerOf(
  request: Request,
  product: Record<string, unknown>,
): Response {
  const { searchParams } = new URL(request.url);
  const fields = searchParams.get('fields')?.split(',') ?? [];
  return HttpResponse.json({
    product: Object.fromEntries(
      Object.entries(product).filter(([field]) => fields.includes(field)),
    ),
    status: 'success',
  });
}

// The fake Open Facts read of one code. It answers with one product.
export function productHandler(
  code: string,
  product: Record<string, unknown>,
  baseUrl = OPEN_FACTS_URL,
) {
  return http.get(readUrlOf(code, baseUrl), ({ request }) =>
    answerOf(request, product),
  );
}

// This function declares the hooks of a spec file of the lookup worker. Each test gets the lookup on and the fake host. It returns the fake Open Facts.
//
// The worker catches a failed read and counts it as a miss. Thus a test does
// not see the error of a call that it did not declare, and the `afterEach` hook
// makes the test fail.
export function useFakeOpenFacts() {
  const openFacts = setupServer();
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    openFacts.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  beforeEach(() => {
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', OPEN_FACTS_URL);
  });

  afterEach(() => {
    openFacts.resetHandlers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test did not declare these calls:\n${calls.join('\n')}`,
      );
    }
  });

  afterAll(() => {
    openFacts.close();
  });

  return openFacts;
}

export interface StartedLookupWorker {
  nutritionFacts: Repository<StoredNutritionFacts>;
  pendingScans: Repository<StoredPendingScan>;
  worker: LookupWorker;
}

// This function starts the review queue module for the running test and closes
// it when the test ends. The module reads the lookup variables when it starts.
export async function startLookupWorker(): Promise<StartedLookupWorker> {
  const moduleReference = await compileReviewQueueModule();
  onTestFinished(() => moduleReference.close());
  const dataSource = moduleReference.get(DataSource);
  return {
    nutritionFacts: dataSource.getRepository(storedNutritionFactsSchema),
    pendingScans: dataSource.getRepository(storedPendingScanSchema),
    worker: moduleReference.get(LookupWorker),
  };
}
