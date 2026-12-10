import type { INestApplication } from '@nestjs/common';
import type { DispatchFunc } from 'light-my-request';

import { Controller, Get, Injectable } from '@nestjs/common';
import { McpModule, Tool } from '@nestjs/mcp';
import { connectMcpClient } from '@nestjs/mcp/testing';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { inject } from 'light-my-request';
import { z } from 'zod';

import type { Problem } from './problems.ts';

import { NextApiModule } from './next-api.module.ts';
import { PROBLEM_TYPES, ProblemException } from './problems.ts';

// A small operation that throws a Next API error.
@Controller()
class ProbeController {
  @Get('probe')
  probe(): never {
    throw new ProblemException(PROBLEM_TYPES.noProduct, 'No product.');
  }
}

// Two small MCP tools. One throws a Next API error. One throws an error that
// is not an `HttpException`.
@Injectable()
class ProbeTools {
  @Tool({
    description: 'Throws a Next API error.',
    inputSchema: z.strictObject({}),
    name: 'throw_problem',
  })
  throwProblem(): never {
    throw new ProblemException(PROBLEM_TYPES.noProduct, 'No product.');
  }

  @Tool({
    description: 'Throws an unexpected error.',
    inputSchema: z.strictObject({}),
    name: 'throw_unexpected',
  })
  throwUnexpected(): never {
    throw new Error('A secret internal fact.');
  }
}

// The MCP client that the in-memory test connection gives.
type Client = Awaited<ReturnType<typeof connectMcpClient>>;

// The text of the one content item of a tool result.
function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [item] = result.content as { text: string; type: string }[];
  return item?.text ?? '';
}

describe('ProblemFilter', () => {
  let app: INestApplication;
  let dispatch: DispatchFunc;
  let client: Client;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      imports: [
        NextApiModule,
        McpModule.forRoot({ name: 'probe', version: '0.0.0' }),
      ],
      providers: [ProbeTools],
    }).compile();
    const adapter = new ExpressAdapter();
    app = moduleRef.createNestApplication(adapter, { logger: false });
    await app.init();
    dispatch = adapter.getInstance<DispatchFunc>();
    client = await connectMcpClient(app);
  });

  afterEach(async () => {
    await client.close();
    await app.close();
  });

  test('turns a Next API error into a Problem Details body with its type and status', async () => {
    // Arrange
    const url = '/probe';

    // Act
    const response = await inject(dispatch, { url });

    // Assert
    // Source: ADR 0014. The error body has the content type
    // `application/problem+json`.
    expect(response.headers['content-type']).toBe('application/problem+json');
    // Source: ADR 0014. The body has the type and the status of the cause, and
    // the request path as `instance`. A pending scan with no product is
    // `/problems/no-product` with the status 409.
    expect(response.json<Problem>()).toMatchObject({
      instance: '/probe',
      status: 409,
      type: '/problems/no-product',
    });
  });

  test('turns a Next API error in a tool call into a tool error with the Problem Details body', async () => {
    // Arrange
    const call = { arguments: {}, name: 'throw_problem' };

    // Act
    const result = await client.callTool(call);

    // Assert
    // Source: ADR 0012. An error of a tool is `isError: true`.
    expect(result.isError).toBe(true);
    // Source: ADR 0012 and ADR 0014. The text is the Next API error body as
    // JSON. A pending scan with no product is `/problems/no-product` with the
    // status 409.
    expect(JSON.parse(textOf(result))).toMatchObject({
      status: 409,
      type: '/problems/no-product',
    });
  });

  test('turns an unexpected error in a tool call into the internal problem with no detail', async () => {
    // Arrange
    const call = { arguments: {}, name: 'throw_unexpected' };

    // Act
    const result = await client.callTool(call);

    // Assert
    // Source: ADR 0012. An error of a tool is `isError: true`.
    expect(result.isError).toBe(true);
    const body: unknown = JSON.parse(textOf(result));
    // Source: ADR 0014 and spec #89. An error that is not an `HttpException`
    // is `/problems/internal` with the status 500.
    expect(body).toMatchObject({ status: 500, type: '/problems/internal' });
    // Source: ADR 0014 and spec #89. The internal problem has no `detail`.
    expect(body).not.toHaveProperty('detail');
  });
});
