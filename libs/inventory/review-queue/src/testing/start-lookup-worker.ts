import type { Repository } from 'typeorm';

import { DataSource } from 'typeorm';

import type { StoredNutritionFacts } from '../lib/storage/stored-nutrition-facts.ts';
import type { StoredPendingScan } from '../lib/storage/stored-pending-scan.ts';

import { LookupWorker } from '../lib/lookup/lookup-worker.ts';
import { storedNutritionFactsSchema } from '../lib/storage/stored-nutrition-facts.ts';
import { storedPendingScanSchema } from '../lib/storage/stored-pending-scan.ts';
import { compileReviewQueueModule } from './review-queue-test-module.ts';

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
