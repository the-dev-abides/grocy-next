import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { Controller, Get } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { inject } from 'light-my-request';

import type { Problem } from './problems.ts';

import { NextApiModule } from './next-api.module.ts';
import { NoQuery } from './no-query.ts';

// A small operation that takes no query field. The guard is private, so the
// test applies it through the decorator.
@Controller()
class ProbeController {
  @Get('probe')
  @NoQuery()
  probe(): { reached: boolean } {
    return { reached: true };
  }
}

describe('NoQueryGuard', () => {
  let app: INestApplication;
  let dispatch: DispatchFunc;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      imports: [NextApiModule],
    }).compile();
    const adapter = new ExpressAdapter();
    app = moduleRef.createNestApplication(adapter);
    await app.init();
    dispatch = adapter.getInstance<DispatchFunc>();
  });

  afterEach(async () => {
    await app.close();
  });

  test('lets a request with no query field reach the operation', async () => {
    // Arrange
    const url = '/probe';

    // Act
    const response = await inject(dispatch, { url });

    // Assert
    // Source: ADR 0014. The API refuses a query that fails the schema. A request
    // with no query field has no unknown field, so it reaches the operation.
    expect(response.json()).toStrictEqual({ reached: true });
  });

  test('refuses a request with one query field with a validation problem', async () => {
    // Arrange
    const url = '/probe?extra=1';

    // Act
    const response = await inject(dispatch, { url });

    // Assert
    const problem = response.json<Problem>();
    // Source: ADR 0014. A query that fails the schema is the problem type
    // `/problems/validation`.
    expect(problem.type).toBe('/problems/validation');
    // Source: ADR 0014 and issue #91. An unknown field is one entry in
    // `errors` with its path and the message "unknown field".
    expect(problem.errors).toStrictEqual([
      { message: 'unknown field', path: 'extra' },
    ]);
  });

  test('refuses a request with two query fields with two errors entries', async () => {
    // Arrange
    const url = '/probe?first=1&second=2';

    // Act
    const response = await inject(dispatch, { url });

    // Assert
    const { errors } = response.json<Problem>();
    // Source: ADR 0014. Each unknown field is one entry in `errors`.
    expect(errors).toHaveLength(2);
    // Source: ADR 0014. The entry has the path and the message "unknown field".
    expect(errors).toContainEqual({ message: 'unknown field', path: 'first' });
    // Source: ADR 0014. The entry has the path and the message "unknown field".
    expect(errors).toContainEqual({ message: 'unknown field', path: 'second' });
  });
});
