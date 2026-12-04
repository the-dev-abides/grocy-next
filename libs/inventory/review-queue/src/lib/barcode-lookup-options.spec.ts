import type { DispatchFunc } from 'light-my-request';

import { inject } from 'light-my-request';
import { setTimeout } from 'node:timers/promises';
import { http, HttpResponse } from 'msw';

import { answerProductsByBarcode } from '../testing/grocy/grocy-rows.ts';
import {
  DEFAULT_OPEN_FACTS_URL,
  GROCY_URLS,
  mockServer,
  openFactsProductUrl,
  setUpTestApp,
} from '../testing/test-app.ts';

// The two lookup variables of ADR 0011 and `docs/development.md`.
// `BARCODE_LOOKUP` turns the online barcode lookup on or off. `OPEN_FACTS_URL`
// sets the Open Facts base URL. Ticket #154 says that a wrong value stops the
// start of the app.
const startApp = setUpTestApp();

// The v3 product read of Open Food Facts. No generated type exists for the
// Open Food Facts API. The fields are the fields of the v3 answer: `status`
// is `success` for a code that the service holds, and `product` holds the
// fields of the read.
interface OpenFactsAnswer {
  product: { product_name: string };
  status: 'success';
}

// An EAN-13 code that no product barcode in Grocy holds. It has 13 digits, so
// it gets the online lookup of ADR 0011.
const UNKNOWN_CODE = '4000000000013';

// The time that the test of the lookup off waits for a lookup that must not
// come.
const LOOKUP_WAIT_MS = 200;

// This function sends a Purchase scan of the unknown code from the scan
// screen and returns the id of the new pending scan.
async function createUnknownCodeScan(express: DispatchFunc): Promise<number> {
  const response = await inject(express, {
    body: { bookingType: 'purchase', code: UNKNOWN_CODE },
    method: 'POST',
    url: '/pending-scans',
  });
  const created: unknown = response.json();
  const { id } = created as { id: number };
  return id;
}

async function readPendingScan(
  express: DispatchFunc,
  id: number,
): Promise<{ lastLookupAt: null | string }> {
  const response = await inject(express, {
    method: 'GET',
    url: `/pending-scans/${String(id)}`,
  });
  const scan: unknown = response.json();
  return scan as { lastLookupAt: null | string };
}

// The lookup runs after the create. ADR 0011: the pending scan records the
// time of its last lookup attempt in every case. This function reads the
// pending scan until it has that time.
function readAfterLookupAttempt(
  express: DispatchFunc,
  id: number,
): Promise<{ lastLookupAt: null | string }> {
  return vi.waitFor(async () => {
    const scan = await readPendingScan(express, id);
    if (scan.lastLookupAt === null) {
      throw new Error('The lookup attempt has not ended.');
    }
    return scan;
  });
}

describe('the lookup variables at the start of the app', () => {
  it('stops the start when BARCODE_LOOKUP is not on or off', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'yes');

    // Act
    const start = startApp();

    // Assert
    // No spec gives the text of the message. The check needs only the name of
    // the variable, so the user knows which value to correct.
    await expect(start).rejects.toThrow('BARCODE_LOOKUP');
  });

  it('stops the start when OPEN_FACTS_URL is not a URL', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', 'open facts');

    // Act
    const start = startApp();

    // Assert
    // No spec gives the text of the message. The check needs only the name of
    // the variable, so the user knows which value to correct.
    await expect(start).rejects.toThrow('OPEN_FACTS_URL');
  });
});

describe('the lookup of a pending scan with an unknown code', () => {
  it('gets the lookup result from the Open Facts address of OPEN_FACTS_URL', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', 'http://open-facts.test');
    const answer: OpenFactsAnswer = {
      product: { product_name: 'Oat Drink Barista' },
      status: 'success',
    };
    mockServer.use(
      http.get(GROCY_URLS.productByBarcode, answerProductsByBarcode({})),
      // The mock answers only at the address of the variable.
      http.get(openFactsProductUrl('http://open-facts.test'), () =>
        HttpResponse.json(answer),
      ),
    );
    const express = await startApp();

    // Act
    const id = await createUnknownCodeScan(express);
    const scan = await readAfterLookupAttempt(express, id);

    // Assert
    // ADR 0011: the name of the lookup result is `product_name`.
    expect(scan).toMatchObject({ lookupResult: { name: 'Oat Drink Barista' } });
  });

  it('gets the lookup result from Open Food Facts when OPEN_FACTS_URL is not set', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', undefined);
    const answer: OpenFactsAnswer = {
      product: { product_name: 'Oat Drink Barista' },
      status: 'success',
    };
    mockServer.use(
      http.get(GROCY_URLS.productByBarcode, answerProductsByBarcode({})),
      // The mock answers only at the default address.
      http.get(openFactsProductUrl(DEFAULT_OPEN_FACTS_URL), () =>
        HttpResponse.json(answer),
      ),
    );
    const express = await startApp();

    // Act
    const id = await createUnknownCodeScan(express);
    const scan = await readAfterLookupAttempt(express, id);

    // Assert
    // ADR 0011: the name of the lookup result is `product_name`, and the
    // service is the Open Facts service that held the product.
    expect(scan).toMatchObject({
      lookupResult: { name: 'Oat Drink Barista', service: 'Open Food Facts' },
    });
  });

  it('gets no lookup result and calls no Open Food Facts when BARCODE_LOOKUP is off', async () => {
    // Arrange
    vi.stubEnv('BARCODE_LOOKUP', 'off');
    vi.stubEnv('OPEN_FACTS_URL', undefined);
    // The test declares no Open Food Facts answer. A call to Open Food Facts
    // thus fails the test through the shared setup.
    mockServer.use(
      http.get(GROCY_URLS.productByBarcode, answerProductsByBarcode({})),
    );
    const express = await startApp();

    // Act
    const id = await createUnknownCodeScan(express);
    // With the lookup off, no lookup attempt comes, so the test waits for a
    // fixed time. The lookup tests above end their lookup in a few
    // milliseconds, so this time is long enough for a lookup to start.
    await setTimeout(LOOKUP_WAIT_MS);
    const scan = await readPendingScan(express, id);

    // Assert
    // `docs/development.md`: off means that the server looks up no unknown
    // code. ADR 0011: the pending scan records each lookup attempt.
    expect(scan).toMatchObject({ lastLookupAt: null, lookupResult: null });
  });
});
