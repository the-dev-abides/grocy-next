import { http, HttpResponse } from 'msw';

import { useFakeExternalSystems } from './fake-external-systems.ts';

// No real host has this name.
export const OPEN_FACTS_URL = 'http://world.openfoodfacts.test';

// The URL of the fake Open Facts read of one code.
export function readUrlOf(code: string, baseUrl = OPEN_FACTS_URL): string {
  return `${baseUrl}/api/v3/product/${code}`;
}

// The answer of a read for a code that the service holds. As Open Facts does,
// the answer holds only the fields that the read names.
export function answerOf(
  request: Request,
  product: Record<string, unknown>,
): Response {
  const { searchParams } = new URL(request.url);
  const fields = searchParams.get('fields')?.split(',') ?? [];
  return HttpResponse.json({
    product: Object.fromEntries(
      Object.entries(product).filter(([field]) => fields.includes(field)),
    ),
    status: 'success',
  });
}

// The answer of a read for a code that no service holds.
export function missAnswer(): Response {
  return HttpResponse.json({ status: 'failure' }, { status: 404 });
}

// The fake Open Facts read of one code. It answers with one product.
export function openFactsProduct(
  code: string,
  product: Record<string, unknown>,
  baseUrl = OPEN_FACTS_URL,
) {
  return http.get(readUrlOf(code, baseUrl), ({ request }) =>
    answerOf(request, product),
  );
}

// This function declares the hooks of a spec file of the lookup worker. Each
// test gets the lookup on and the fake host. It returns the fake Open Facts.
export function useFakeOpenFacts() {
  const openFacts = useFakeExternalSystems();

  beforeEach(() => {
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', OPEN_FACTS_URL);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  return openFacts;
}
