import type { Problem } from '@grocy-next/shared-next-api';
import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { NextApiModule } from '@grocy-next/shared-next-api';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { inject } from 'light-my-request';

import { McpTokenGuard } from './mcp-token.guard.ts';

// A token of 64 characters, as `openssl rand -hex 32` makes it.
const TOKEN =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

// A small operation behind the guard. The Next API module supplies the
// problem body of the error.
@Controller()
@UseGuards(new McpTokenGuard(TOKEN))
class ProbeController {
  @Get('probe')
  probe(): { reached: boolean } {
    return { reached: true };
  }
}

describe('McpTokenGuard', () => {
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

  test('refuses a request with no token with the unauthorized problem', async () => {
    // Arrange
    const request = { url: '/probe' };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: ADR 0012 and issue #114. A missing header is the problem type
    // `/problems/unauthorized`.
    expect(response.json<Problem>().type).toBe('/problems/unauthorized');
  });

  test('refuses a wrong token with the unauthorized problem', async () => {
    // Arrange
    const request = {
      headers: { authorization: 'Bearer not-the-token' },
      url: '/probe',
    };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: ADR 0012 and issue #114. A wrong token is the problem type
    // `/problems/unauthorized`.
    expect(response.json<Problem>().type).toBe('/problems/unauthorized');
  });

  test('refuses a token that differs by one character with the unauthorized problem', async () => {
    // Arrange
    // The last character is `e` in place of `f`.
    const request = {
      headers: {
        authorization:
          'Bearer 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdee',
      },
      url: '/probe',
    };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: issue #114. A token that is different by one character is
    // refused with the problem type `/problems/unauthorized`.
    expect(response.json<Problem>().type).toBe('/problems/unauthorized');
  });

  test('lets a request with the correct token reach the operation', async () => {
    // Arrange
    const request = {
      headers: {
        authorization:
          'Bearer 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      },
      url: '/probe',
    };

    // Act
    const response = await inject(dispatch, request);

    // Assert
    // Source: ADR 0012. The guard refuses only a mismatch, so a request with
    // the correct token reaches the operation.
    expect(response.json()).toStrictEqual({ reached: true });
  });
});
