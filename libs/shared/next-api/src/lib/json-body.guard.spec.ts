import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { Controller, Post } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { inject } from 'light-my-request';

import type { Problem } from './problems.ts';

import { NextApiModule } from './next-api.module.ts';

// A small operation that takes a body. The Next API module applies the guard
// to each operation, so the test applies it through that module.
@Controller()
class ProbeController {
  @Post('probe')
  probe(): { reached: boolean } {
    return { reached: true };
  }
}

describe('JsonBodyGuard', () => {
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

  test('refuses a body that is not JSON with the not-json problem', async () => {
    // Arrange
    const request = {
      headers: { 'content-type': 'text/plain' },
      method: 'POST' as const,
      payload: 'name=Milk',
      url: '/probe',
    };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: ADR 0014 and issue #91. A body that is not JSON is the problem
    // type `/problems/not-json`.
    expect(response.json<Problem>().type).toBe('/problems/not-json');
  });

  test('lets a JSON body reach the operation', async () => {
    // Arrange
    const request = {
      method: 'POST' as const,
      payload: { name: 'Milk' },
      url: '/probe',
    };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: ADR 0014. A request body of the Next API is JSON, so a JSON
    // body reaches the operation.
    expect(response.json()).toStrictEqual({ reached: true });
  });
});
