import {
  aProduct,
  aProductDetailsResponse,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import {
  barcodeUrl,
  grocyFailure,
  grocyRefusal,
  knownBarcode,
  productHandler,
  productUrl,
  unknownBarcode,
} from '../testing/fake-grocy.ts';
import { openFactsProduct } from '../testing/fake-open-facts.ts';
import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const NO_SUCH_ID = 699;
const A_PURCHASE_SCAN = { bookingType: 'purchase', code: A_CODE } as const;
const AN_INVENTORY_SCAN = { bookingType: 'inventory', code: A_CODE } as const;
const THE_PRODUCT = { id: A_PRODUCT_ID };

describe('PendingScansController create', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  describe('a new code', () => {
    test('stores the row', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0014 and issue #88. The body of a change is the row as
      // stored.
      await expect(
        app.controller.read({ id: result.id }),
      ).resolves.toMatchObject({ bookingType: 'purchase', code: A_CODE });
    });

    test('gives a row with the code as scanned and null in each unset optional field', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0014. An unset optional field is `null`. In a `POST` body an
      // absent optional field means unset. Source: issue #88. The row stores
      // the code as scanned, and the default price type is `unit`.
      expect(result).toMatchObject({
        bookingType: 'purchase',
        code: A_CODE,
        dueDate: null,
        error: null,
        lastLookupAt: null,
        locationId: null,
        lookupResult: null,
        note: null,
        price: null,
        priceType: 'unit',
        productBarcodeId: null,
        productGroupId: null,
        productId: null,
        quantityUnitId: null,
        stockEntryId: null,
        storeId: null,
        toLocationId: null,
        writeInName: null,
      });
    });

    test('sets the Location header to the path of the new row', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      await app.controller.create(A_PURCHASE_SCAN, app.request, app.response);

      // Assert
      // Source: ADR 0014. A create has a `Location` header, and the id is an
      // auto-increment column, so the first id is 1. Source: ADR 0010. The path
      // of a row is `/api/v2/pending-scans/{id}`.
      expect(app.response.getHeader('Location')).toBe(
        '/api/v2/pending-scans/1',
      );
    });

    test('stores the defaults of the body', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const body = {
        ...A_PURCHASE_SCAN,
        amount: 2,
        dueDate: '2027-01-01',
        locationId: 100,
        note: 'A note',
        price: 3,
        priceType: 'total',
        productGroupId: 300,
        quantityUnitId: 400,
        storeId: 200,
        writeInName: 'A name',
      } as const;

      // Act
      const result = await app.controller.create(
        body,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The create call carries the code, the booking type,
      // the defaults, and the price. Source: issue #88 lists the optional
      // defaults of the create body.
      expect(result).toMatchObject(body);
    });

    test('gives the amount one to a Purchase with no amount', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A Purchase with no `amount` from the body and no
      // barcode amount has the amount one.
      expect(result.amount).toBe(1);
    });

    test('gives no amount to an Inventory scan', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. For Inventory, `amount` stays `null`.
      expect(result.amount).toBeNull();
    });

    test('stores a product and no code for a body with only a product', async () => {
      // Arrange
      app.externalSystems.use(productHandler(A_PRODUCT_ID));

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', productId: A_PRODUCT_ID },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The pending scan needs a code or a product. A pending
      // scan can have a product and no code.
      expect(result).toMatchObject({ code: null, productId: A_PRODUCT_ID });
    });
  });

  describe('the lookup result', () => {
    test('has no lookup result in the create response', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));

      // Act
      const created = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #97. A lookup result is never in the create response.
      expect(created.lookupResult).toBeNull();
    });
  });

  describe('a code that a product barcode matches', () => {
    test('sets the product and copies the product barcode defaults', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, {
          amount: 2,
          note: 'A barcode note',
          qu_id: 401,
          shopping_location_id: 200,
        }),
      );

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A match sets the product and copies the barcode
      // defaults: amount, unit, store, last price, and note.
      expect(result).toMatchObject({
        amount: 2,
        note: 'A barcode note',
        productId: A_PRODUCT_ID,
        quantityUnitId: 401,
        storeId: 200,
      });
    });

    test('enters the last price as a unit price of one barcode amount', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, { amount: 4, last_price: 10 }),
      );

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010, as the code review of the scan screens amended it. A
      // barcode last price enters as a unit price: the last price divided by
      // the product barcode amount. The ADR wins over the `total` price of
      // issue #88.
      expect(result).toMatchObject({ price: 2.5, priceType: 'unit' });
    });

    test('enters the last price as it is when the barcode has no amount', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, { last_price: 10 }),
      );

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The unit price is the last price divided by the
      // product barcode amount when the product barcode has one.
      expect(result).toMatchObject({ price: 10, priceType: 'unit' });
    });

    test('keeps the values of the body over the product barcode defaults', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, {
          amount: 2,
          last_price: 10,
          note: 'A barcode note',
          qu_id: 401,
          shopping_location_id: 200,
        }),
      );
      const values = {
        amount: 9,
        note: 'A note',
        price: 7,
        priceType: 'total',
        quantityUnitId: 402,
        storeId: 201,
      } as const;

      // Act
      const result = await app.controller.create(
        { ...A_PURCHASE_SCAN, ...values },
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A match copies the defaults only where the create
      // body left the field unset.
      expect(result).toMatchObject(values);
    });

    test('copies only the note and the product to an Inventory scan', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode(A_CODE, THE_PRODUCT, {
          amount: 2,
          last_price: 10,
          note: 'A barcode note',
          qu_id: 401,
          shopping_location_id: 200,
        }),
      );

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010 and issue #88. For Inventory, copy none of `amount`,
      // `quantityUnitId`, `price`, and `storeId`.
      expect(result).toMatchObject({
        amount: null,
        note: 'A barcode note',
        price: null,
        productId: A_PRODUCT_ID,
        quantityUnitId: null,
        storeId: null,
      });
    });

    test.each([
      { scanned: '0123456789012', stored: '123456789012' },
      { scanned: '123456789012', stored: '0123456789012' },
    ])(
      'matches the code $scanned to the product barcode $stored and stores the code as scanned',
      async ({ scanned, stored }) => {
        // Arrange
        app.externalSystems.use(
          unknownBarcode(scanned),
          knownBarcode(stored, THE_PRODUCT),
        );

        // Act
        const result = await app.controller.create(
          { bookingType: 'purchase', code: scanned },
          app.request,
          app.response,
        );

        // Assert
        // Source: ADR 0011. The product barcode match treats a 12-digit code and
        // its 13-digit form with a leading zero as one code. Source: issue #88.
        // The row stores the code as scanned.
        expect(result).toMatchObject({
          code: scanned,
          productId: A_PRODUCT_ID,
        });
      },
    );

    test('copies the defaults of a product barcode that differs only in case', async () => {
      // Arrange
      app.externalSystems.use(
        knownBarcode('abc12345', THE_PRODUCT, {
          amount: 2,
          barcode: 'ABC12345',
        }),
      );

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', code: 'abc12345' },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0011 and issue #88. The product barcode match ignores case.
      expect(result.amount).toBe(2);
    });

    test('counts an inactive product as no match', async () => {
      // Arrange
      app.externalSystems.use(
        http.get(barcodeUrl(A_CODE), () => {
          return HttpResponse.json(
            aProductDetailsResponse({
              product: aProduct({ active: 0, id: A_PRODUCT_ID }),
            }),
          );
        }),
      );

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. An inactive product counts as no match.
      expect(result.productId).toBeNull();
    });
  });

  describe('a Grocycode', () => {
    test('sets the product of a product Grocycode', async () => {
      // Arrange
      app.externalSystems.use(productHandler(A_PRODUCT_ID));

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', code: 'grcy:p:600' },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0011 and issue #88. The resolution order starts with a
      // product Grocycode, `grcy:p:<id>`.
      expect(result.productId).toBe(A_PRODUCT_ID);
    });

    test('counts a Grocycode of another type as no match', async () => {
      // Arrange: the code names a location, so the create reads no product.

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', code: 'grcy:l:100' },
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A Grocycode of another type counts as no match.
      expect(result.productId).toBeNull();
    });
  });

  describe('the problems', () => {
    test('throws the unknown-id problem when Grocy refuses the product id', async () => {
      // Arrange
      app.externalSystems.use(
        http.get(productUrl(NO_SUCH_ID), () =>
          grocyRefusal('No product has this id.'),
        ),
      );

      // Act
      const call = app.controller.create(
        { bookingType: 'purchase', productId: NO_SUCH_ID },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0014. An id in the body that names nothing blocks the
      // change. Source: issue #88. The problem type is `/problems/unknown-id`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/unknown-id' },
      });
    });

    test('throws the grocy-unavailable problem when Grocy answers 500', async () => {
      // Arrange
      app.externalSystems.use(http.get(barcodeUrl(A_CODE), grocyFailure));

      // Act
      const call = app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-unavailable' },
      });
    });
  });
});

// The test calls `runNext` directly after the create, before a timer can start
// the worker. Thus the test runs the worker, and each result is in the row when
// `runNext` ends.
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
        openFactsProduct(code, { product_name: 'Oat drink' }),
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

  test('gives no lookup to a code that a product barcode matches', async () => {
    // Arrange
    app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));

    // Act
    const created = await app.controller.create(
      A_PURCHASE_SCAN,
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
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      unknownBarcode(A_CODE),
    );

    // Act
    const created = await app.controller.create(
      { ...A_PURCHASE_SCAN, productId: A_PRODUCT_ID },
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
});
