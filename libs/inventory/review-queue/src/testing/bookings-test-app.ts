import type { TestingModule } from '@nestjs/testing';
import type { SetupServer } from 'msw/node';
import type { Repository } from 'typeorm';

import { DataSource } from 'typeorm';

import type {
  PendingScanToStore,
  StoredPendingScan,
} from '../lib/storage/stored-pending-scan.ts';

import { BookingsController } from '../lib/bookings.controller.ts';
import { PendingScansController } from '../lib/pending-scans.controller.ts';
import { storedPendingScanSchema } from '../lib/storage/stored-pending-scan.ts';
import { aPendingScanToStore } from './a-pending-scan-to-store.ts';
import { useFakeExternalSystems } from './fake-external-systems.ts';
import { compileReviewQueueModule } from './review-queue-test-module.ts';

// The bookings controller under test on the real services and a real database
// that runs in memory. Each start gets a new empty database. The lookup is
// off, so no row starts a lookup. No operation of the bookings controller
// reads a pending scan, so a test reads the queue through the list of the
// pending scans controller.
export class BookingsTestApp {
  private moduleRef!: TestingModule;
  private pendingScans!: Repository<StoredPendingScan>;
  controller!: BookingsController;
  pendingScansController!: PendingScansController;

  constructor(readonly externalSystems: SetupServer) {}

  async close(): Promise<void> {
    await this.moduleRef.close();
  }

  async start(): Promise<void> {
    vi.stubEnv('BARCODE_LOOKUP', 'off');
    this.moduleRef = await compileReviewQueueModule();
    this.controller = this.moduleRef.get(BookingsController);
    this.pendingScansController = this.moduleRef.get(PendingScansController);
    this.pendingScans = this.moduleRef
      .get(DataSource)
      .getRepository(storedPendingScanSchema);
  }

  store(overrides: Partial<PendingScanToStore>): Promise<StoredPendingScan> {
    return this.pendingScans.save(aPendingScanToStore(overrides));
  }
}

// This function makes the test app and its hooks. Each test gets a new app.
export function useBookingsTestApp(): BookingsTestApp {
  const app = new BookingsTestApp(useFakeExternalSystems());

  beforeEach(async () => {
    await app.start();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  return app;
}
