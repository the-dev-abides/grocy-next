import type { ChildProcess } from 'node:child_process';

import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { findImposterCli } from './imposter-options.ts';

// The Vitest global setup of each test project calls this module, as ADR 0015
// decided. It starts the two Imposter mocks before the tests of the project
// and stops them after the tests. The mocks are the two mocks of the
// end-to-end tests, with the same response files. Each test project gives
// two ports of its own, so the test projects and the end-to-end tests can run
// at one time. The Imposter CLI is on the PATH. The development documentation
// names it.
const MOCKS = path.join(import.meta.dirname, '..');
const SPEC_SCRIPT = path.join(MOCKS, 'src', 'complete-grocy-spec.mjs');

// The addresses of the two mocks of one test project.
export interface MockUrls {
  grocy: string;
  openFacts: string;
}

const START_TIMEOUT_MS = 60_000;
const POLL_MS = 250;

interface Mock {
  child: ChildProcess;
  hasStopped: boolean;
  output: string[];
  url: string;
}

function startMock(imposterCli: string, folder: string, url: string): Mock {
  const { port } = new URL(url);
  const child = spawn(
    imposterCli,
    [
      'up',
      path.join(MOCKS, folder),
      '--port',
      port,
      '--auto-restart=false',
      '--log-level',
      'info',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const mock: Mock = { child, hasStopped: false, output: [], url };
  const keep = (chunk: Buffer): void => {
    mock.output.push(chunk.toString());
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.on('error', (error) => {
    mock.output.push(error.message);
    mock.hasStopped = true;
  });
  child.on('exit', () => {
    mock.hasStopped = true;
  });
  return mock;
}

async function isUp(url: string): Promise<boolean> {
  try {
    const response = await fetch(`${url}/system/status`);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitUntilUp(mock: Mock): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (mock.hasStopped) {
      throw new Error(
        `The mock at ${mock.url} stopped.\n${mock.output.join('')}`,
      );
    }
    if (await isUp(mock.url)) {
      return;
    }
    await wait(POLL_MS);
  }
  throw new Error(
    `The mock at ${mock.url} did not answer within ${String(START_TIMEOUT_MS)} ms.\n${mock.output.join('')}`,
  );
}

function stopMock(mock: Mock): Promise<void> {
  return new Promise((resolve) => {
    if (mock.hasStopped) {
      resolve();
      return;
    }
    mock.child.once('exit', () => {
      resolve();
    });
    mock.child.kill('SIGTERM');
  });
}

// The mocks start one after the other. On a new machine, the first start
// downloads the native engine. Two starts at one time write and run the
// same engine file, and the operating system then refuses to run it with
// "text file busy". The second start finds the downloaded engine.
async function startMocksOneByOne(
  imposterCli: string,
  urls: MockUrls,
  mocks: Mock[],
): Promise<void> {
  for (const [folder, url] of [
    ['grocy', urls.grocy],
    ['open-food-facts', urls.openFacts],
  ] as const) {
    const mock = startMock(imposterCli, folder, url);
    mocks.push(mock);
    await waitUntilUp(mock);
  }
}

// This function starts the two mocks and returns the function that stops
// them. A Vitest global setup returns that function, so Vitest calls it after
// the tests.
export async function startImposterMocks(
  urls: MockUrls,
): Promise<() => Promise<void>> {
  const imposterCli = findImposterCli();
  execFileSync(process.execPath, [SPEC_SCRIPT], { stdio: 'inherit' });
  const mocks: Mock[] = [];
  const stopAll = async (): Promise<void> => {
    await Promise.all(mocks.map((mock) => stopMock(mock)));
  };
  try {
    await startMocksOneByOne(imposterCli, urls, mocks);
  } catch (error) {
    await stopAll();
    throw error;
  }
  return stopAll;
}
