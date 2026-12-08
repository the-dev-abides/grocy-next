import type { TestingModule } from '@nestjs/testing';

import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ReviewQueueModule } from '../lib/review-queue.module.ts';
import { CreatePendingScan1794369600000 } from '../lib/storage/migrations/1794369600000-create-pending-scan.ts';
import { CreateNutritionFacts1794456000000 } from '../lib/storage/migrations/1794456000000-create-nutrition-facts.ts';
import { AddConsumeTransferFields1794891600000 } from '../lib/storage/migrations/1794891600000-add-consume-transfer-fields.ts';
import { storedNutritionFactsSchema } from '../lib/storage/stored-nutrition-facts.ts';
import { storedPendingScanSchema } from '../lib/storage/stored-pending-scan.ts';

// This function builds the real review queue module on a real database that
// runs in memory, as ADR 0015 decided. The migrations of the API create the
// tables. The module reads the lookup variables when this function runs, so a
// test sets them first. Each call gets a new empty database.
export function compileReviewQueueModule(): Promise<TestingModule> {
  return Test.createTestingModule({
    imports: [
      TypeOrmModule.forRoot({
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
      }),
      ReviewQueueModule.forRoot({ apiVersion: '0.0.0' }),
    ],
  }).compile();
}
