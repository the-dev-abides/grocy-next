import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { Body, Controller, Post } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { inject } from 'light-my-request';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

import type { Problem } from './problems.ts';

import { NextApiModule } from './next-api.module.ts';

// A small body with two fields. The schema is strict, as ADR 0012 decided.
class ProbeBody extends createZodDto(
  z.strictObject({ amount: z.number(), name: z.string() }),
) {}

// A small operation that takes the body. The pipe validates the body
// parameter, because the parameter has a Zod DTO.
@Controller()
class ProbeController {
  @Post('probe')
  probe(@Body() body: ProbeBody): ProbeBody {
    return body;
  }
}

describe('NextApiValidationPipe', () => {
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

  test('refuses a body with two bad fields with one errors entry for each field', async () => {
    // Arrange
    const payload = { amount: 'two', name: 7 };

    // Act
    const response = await inject(dispatch, {
      method: 'POST',
      payload,
      url: '/probe',
    });

    // Assert
    const problem = response.json<Problem>();
    // Source: ADR 0014. A body that fails the Zod schema is the problem type
    // `/problems/validation`.
    expect(problem.type).toBe('/problems/validation');
    // Source: ADR 0014. A validation problem has the status 400.
    expect(problem.status).toBe(400);
    // Source: ADR 0014 and spec #89. `errors` has one `{path, message}` entry
    // for each bad field.
    expect(problem.errors).toHaveLength(2);
    // Source: ADR 0014. The entry of a bad field has the path of that field.
    expect(problem.errors).toContainEqual(
      expect.objectContaining({ path: 'amount' }),
    );
    // Source: ADR 0014. The entry of a bad field has the path of that field.
    expect(problem.errors).toContainEqual(
      expect.objectContaining({ path: 'name' }),
    );
  });

  test('reports an extra field as an unknown field', async () => {
    // Arrange
    const payload = { amount: 2, extra: true, name: 'Milk' };

    // Act
    const response = await inject(dispatch, {
      method: 'POST',
      payload,
      url: '/probe',
    });

    // Assert
    const problem = response.json<Problem>();
    // Source: ADR 0014. A body that fails the Zod schema is the problem type
    // `/problems/validation`.
    expect(problem.type).toBe('/problems/validation');
    // Source: ADR 0014 and issue #91. An unknown field is one entry in
    // `errors` with its path and the message "unknown field".
    expect(problem.errors).toStrictEqual([
      { message: 'unknown field', path: 'extra' },
    ]);
  });
});
