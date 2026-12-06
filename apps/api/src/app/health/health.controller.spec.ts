import type { TestingModule } from '@nestjs/testing';

import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { StorageModule } from '../storage/storage.module.ts';
import { HealthController } from './health.controller.ts';
import { HealthModule } from './health.module.ts';

describe('HealthController', () => {
  let moduleRef: TestingModule;
  let controller: HealthController;

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [StorageModule, HealthModule],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  describe('live', () => {
    test('answers with success while the process runs', async () => {
      // Arrange
      // The test module above supplies the running app.

      // Act
      const result = await controller.live();

      // Assert
      // Source: issues #39 and #41. The liveness probe answers with success
      // while the process runs.
      expect(result.status).toBe('ok');
    });
  });

  describe('startup', () => {
    test('answers with success when the migrations have run', async () => {
      // Arrange
      // The storage module runs all the listed migrations at start.

      // Act
      const result = await controller.startup();

      // Assert
      // Source: issue #41. The startup probe answers with success when the
      // migrations have run.
      expect(result.status).toBe('ok');
    });

    test('answers with failure when a listed migration has not run', async () => {
      // Arrange
      const dataSource = moduleRef.get(DataSource);
      await dataSource.query('DELETE FROM migrations WHERE name = ?', [
        'AddConsumeTransferFields1794891600000',
      ]);

      // Act
      const call = controller.startup();

      // Assert
      // Source: the requirements comment on issue #41. The startup probe
      // answers with failure when a listed migration has not run.
      await expect(call).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  describe('ready', () => {
    test('answers with success when the database connection answers', async () => {
      // Arrange
      // The storage module opens the database connection at start.

      // Act
      const result = await controller.ready();

      // Assert
      // Source: issue #41. The readiness probe answers with success when the
      // database answers.
      expect(result.status).toBe('ok');
    });

    test('answers with failure when the database connection is lost', async () => {
      // Arrange
      const dataSource = moduleRef.get(DataSource);
      await dataSource.destroy();

      // Act
      const call = controller.ready();

      // Assert
      // Source: issue #41. The readiness probe answers with failure when the
      // database does not answer.
      await expect(call).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });
});
