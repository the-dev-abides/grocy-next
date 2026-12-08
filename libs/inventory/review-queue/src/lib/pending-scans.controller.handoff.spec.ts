import { http, HttpResponse } from 'msw';

import {
  knownBarcode,
  productRead,
  unknownBarcode,
} from '../testing/fake-grocy.ts';
import {
  OPEN_FACTS_URL,
  usePendingScansTestApp,
} from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;

// The fake Open Facts read of one code. It answers with one product.
function openFactsProduct(code: string) {
  return http.get(`${OPEN_FACTS_URL}/api/v3/product/${code}`, () => {
    return HttpResponse.json({
      code,
      product: { product_name: 'Oat drink' },
      status: 'success',
    });
  });
}

describe('PendingScansController create, the handoff to the lookup worker', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('on');
  });

  test.each([
    { code: '50123452', forms: ['50123452'], name: '8 digits' },
    {
      code: '123456789012',
      forms: ['123456789012', '0123456789012'],
      name: '12 digits',
    },
    { code: A_CODE, forms: [A_CODE], name: '13 digits' },
    { code: '12345678901234', forms: ['12345678901234'], name: '14 digits' },
  ])(
    'hands a new code of $name to the lookup worker',
    async ({ code, forms }) => {
      // Arrange
      app.externalSystems.use(
        ...forms.map((form) => unknownBarcode(form)),
        openFactsProduct(code),
      );

      // Act
      const created = await app.controller.create(
        { bookingType: 'purchase', code },
        app.request,
        app.response,
      );
      await app.worker.runNext();

      // Assert
      // Source: ADR 0011 and issue #97. The create stores the row and queues the
      // lookup for a code of 8, 12, 13, or 14 digits. The worker updates the
      // row with the result.
      const stored = await app.controller.read({ id: created.id });
      expect(stored.lookupResult).toMatchObject({ name: 'Oat drink' });
    },
  );

  test('has no lookup result in the create response', async () => {
    // Arrange
    app.externalSystems.use(unknownBarcode(A_CODE));

    // Act
    const created = await app.controller.create(
      { bookingType: 'purchase', code: A_CODE },
      app.request,
      app.response,
    );

    // Assert
    // Source: issue #97. A lookup result is never in the create response.
    expect(created.lookupResult).toBeNull();
  });

  test('gives no lookup to a code that a product barcode matches', async () => {
    // Arrange
    app.externalSystems.use(knownBarcode(A_CODE, { id: A_PRODUCT_ID }));

    // Act
    const created = await app.controller.create(
      { bookingType: 'purchase', code: A_CODE },
      app.request,
      app.response,
    );
    await app.worker.runNext();

    // Assert
    // Source: issue #97. The create queues the lookup when the row has no
    // product.
    const stored = await app.controller.read({ id: created.id });
    expect(stored.lastLookupAt).toBeNull();
  });

  test('gives no lookup to a body with a product and a code', async () => {
    // Arrange
    app.externalSystems.use(productRead(A_PRODUCT_ID), unknownBarcode(A_CODE));

    // Act
    const created = await app.controller.create(
      { bookingType: 'purchase', code: A_CODE, productId: A_PRODUCT_ID },
      app.request,
      app.response,
    );
    await app.worker.runNext();

    // Assert
    // Source: issue #97. The create queues the lookup when the row has no
    // product.
    const stored = await app.controller.read({ id: created.id });
    expect(stored.lastLookupAt).toBeNull();
  });

  test('gives no lookup to a row with a write-in name', async () => {
    // Arrange
    app.externalSystems.use(unknownBarcode(A_CODE));

    // Act
    const created = await app.controller.create(
      { bookingType: 'purchase', code: A_CODE, writeInName: 'A name' },
      app.request,
      app.response,
    );
    await app.worker.runNext();

    // Assert
    // Source: issue #97. The create queues the lookup when the row has no
    // write-in name.
    const stored = await app.controller.read({ id: created.id });
    expect(stored.lastLookupAt).toBeNull();
  });

  test.each([
    { code: '4011', name: 'a typed produce code of 4 digits' },
    { code: '1234567', name: 'a code of 7 digits' },
    { code: '123456789', name: 'a code of 9 digits' },
    { code: '12345678901', name: 'a code of 11 digits' },
    { code: '123456789012345', name: 'a code of 15 digits' },
    { code: 'ABC12345', name: 'a Code 128 value of 8 characters' },
  ])('gives no lookup to $name', async ({ code }) => {
    // Arrange
    app.externalSystems.use(unknownBarcode(code));

    // Act
    const created = await app.controller.create(
      { bookingType: 'purchase', code },
      app.request,
      app.response,
    );
    await app.worker.runNext();

    // Assert
    // Source: ADR 0011 and issue #97. The online lookup runs only for a code of
    // 8, 12, 13, or 14 digits.
    const stored = await app.controller.read({ id: created.id });
    expect(stored.lastLookupAt).toBeNull();
  });
});
