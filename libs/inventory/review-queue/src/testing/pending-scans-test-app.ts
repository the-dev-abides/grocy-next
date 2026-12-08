import type { TestingModule } from '@nestjs/testing';
import type { Repository } from 'typeorm';

import { setupServer } from 'msw/node';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { DataSource } from 'typeorm';

import type { StoredNutritionFacts } from '../lib/storage/stored-nutrition-facts.ts';
import type {
  PendingScanToStore,
  StoredPendingScan,
} from '../lib/storage/stored-pending-scan.ts';

import { LookupWorker } from '../lib/lookup/lookup-worker.ts';
import { PendingScansController } from '../lib/pending-scans.controller.ts';
import { storedNutritionFactsSchema } from '../lib/storage/stored-nutrition-facts.ts';
import { storedPendingScanSchema } from '../lib/storage/stored-pending-scan.ts';
import { aPendingScanToStore } from './a-pending-scan-to-store.ts';
import { compileReviewQueueModule } from './review-queue-test-module.ts';

// No real host has this name.
export const OPEN_FACTS_URL = 'http://open-facts.test';
const COLLECTION_PATH = '/api/v2/pending-scans';

// The controller under test on the real services and a real database that runs
// in memory. A test starts the app in `beforeEach`, because the module reads
// the lookup variables when it starts. Each start gets a new empty database.
export class PendingScansTestApp {
  private moduleRef!: TestingModule;
  readonly externalSystems = setupServer();
  controller!: PendingScansController;
  nutritionFacts!: Repository<StoredNutritionFacts>;
  pendingScans!: Repository<StoredPendingScan>;
  request!: IncomingMessage;
  response!: ServerResponse;
  worker!: LookupWorker;

  async close(): Promise<void> {
    await this.moduleRef.close();
  }

  async start(barcodeLookup: 'off' | 'on'): Promise<void> {
    vi.stubEnv('BARCODE_LOOKUP', barcodeLookup);
    vi.stubEnv('OPEN_FACTS_URL', OPEN_FACTS_URL);
    this.moduleRef = await compileReviewQueueModule();
    this.controller = this.moduleRef.get(PendingScansController);
    this.worker = this.moduleRef.get(LookupWorker);
    const dataSource = this.moduleRef.get(DataSource);
    this.pendingScans = dataSource.getRepository(storedPendingScanSchema);
    this.nutritionFacts = dataSource.getRepository(storedNutritionFactsSchema);
    this.request = new IncomingMessage(new Socket());
    this.request.url = COLLECTION_PATH;
    // A new response has the status 200. The status of a create starts at 201,
    // so the check of a repeat scan can fail.
    this.response = new ServerResponse(this.request);
    this.response.statusCode = 201;
  }

  store(overrides: Partial<PendingScanToStore>): Promise<StoredPendingScan> {
    return this.pendingScans.save(aPendingScanToStore(overrides));
  }
}

// This function makes the test app and its hooks. A call that the test did not
// declare makes the test fail. The Grocy client changes a failed call into a
// problem, and the worker counts it as a miss. Thus a test does not always see
// the error of an undeclared call, and the hook below makes the test fail.
export function usePendingScansTestApp(): PendingScansTestApp {
  const app = new PendingScansTestApp();
  const undeclaredCalls: string[] = [];

  beforeAll(() => {
    app.externalSystems.listen({
      onUnhandledFrame: async ({ frame }) => {
        undeclaredCalls.push(await frame.getUnhandledMessage());
        throw new Error('The test did not declare this call.');
      },
    });
  });

  afterEach(async () => {
    app.externalSystems.resetHandlers();
    vi.unstubAllEnvs();
    await app.close();
    const calls = undeclaredCalls.splice(0);
    if (calls.length > 0) {
      throw new Error(
        `The test did not declare these calls:\n${calls.join('\n')}`,
      );
    }
  });

  afterAll(() => {
    app.externalSystems.close();
  });

  return app;
}
