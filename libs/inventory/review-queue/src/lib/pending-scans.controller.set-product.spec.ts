import {
  aProduct,
  aProductDetailsWithBarcode,
  aProductBarcode,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import {
  grocyFailure,
  grocyRefusal,
  PRODUCT_BARCODES_URL,
  productRead,
  productUrl,
  unknownBarcode,
} from '../testing/fake-grocy.ts';
import {
  OPEN_FACTS_URL,
  usePendingScansTestApp,
} from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const A_BARCODE_ID = 800;
const SET_THE_PRODUCT = { productId: A_PRODUCT_ID };
const A_LOOKUP_RESULT = {
  brand: null,
  imageUrl: 'http://images.open-facts.test/front.400.jpg',
  name: 'Oat drink',
  netQuantity: null,
  netQuantityUnit: null,
  packageShapes: [],
  quantityText: null,
  service: 'Open Food Facts',
  sourceUrl: 'http://open-facts.test/product',
};
const GROCY_UNAVAILABLE = {
  problem: { type: '/problems/grocy-unavailable' },
};

// The fake Grocy read of one product with one product barcode.
function productWithBarcode(barcode: string) {
  return http.get(productUrl(A_PRODUCT_ID), () => {
    return HttpResponse.json(
      aProductDetailsWithBarcode(
        aProduct({ id: A_PRODUCT_ID }),
        aProductBarcode({ barcode }),
      ),
    );
  });
}

// The fake Grocy write of a product barcode that Grocy accepts.
function acceptedBarcode() {
  return http.post(PRODUCT_BARCODES_URL, () =>
    HttpResponse.json({ created_object_id: A_BARCODE_ID }),
  );
}

describe('PendingScansController update, a change of the product', () => {
  const app = usePendingScansTestApp();

  describe('with BARCODE_LOOKUP=off', () => {
    beforeEach(async () => {
      await app.start('off');
    });

    test('writes the code to the product in Grocy', async () => {
      // Arrange
      const writes: unknown[] = [];
      app.externalSystems.use(
        productRead(A_PRODUCT_ID),
        http.post(PRODUCT_BARCODES_URL, async ({ request }) => {
          writes.push(await request.json());
          return HttpResponse.json({ created_object_id: A_BARCODE_ID });
        }),
      );
      const row = await app.store({ code: A_CODE });

      // Act
      await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0010. An update that sets an existing product adds the code
      // to that product in Grocy.
      expect(writes).toStrictEqual([
        { barcode: A_CODE, product_id: A_PRODUCT_ID },
      ]);
    });

    test('returns the product and the id of the new product barcode', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID), acceptedBarcode());
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: ADR 0014 and issue #88. The resource carries the id of the
      // product barcode that the update added.
      expect(result).toMatchObject({
        productBarcodeId: A_BARCODE_ID,
        productId: A_PRODUCT_ID,
      });
    });

    test('stores the row', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID), acceptedBarcode());
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: ADR 0014. The body of a change is the resource as stored.
      await expect(app.controller.read({ id: row.id })).resolves.toStrictEqual(
        result,
      );
    });

    test('writes the code when the update changes the product of the row', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID), acceptedBarcode());
      const row = await app.store({ code: A_CODE, productId: 601 });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The writes run for a `PATCH` that sets `productId` on
      // a row that had none, or changes it.
      expect(result.productBarcodeId).toBe(A_BARCODE_ID);
    });

    test('clears the write-in name and the unit', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID), acceptedBarcode());
      const row = await app.store({
        code: A_CODE,
        quantityUnitId: 400,
        writeInName: 'A name',
      });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The update clears `writeInName` and sets
      // `quantityUnitId` to `null`.
      expect(result).toMatchObject({ quantityUnitId: null, writeInName: null });
    });

    test('sets the default location of the product when the row has no location', async () => {
      // Arrange
      app.externalSystems.use(
        productRead(A_PRODUCT_ID, { location_id: 105 }),
        acceptedBarcode(),
      );
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The update sets `locationId` to the product default
      // location when the row had none.
      expect(result.locationId).toBe(105);
    });

    test('keeps the location of the row', async () => {
      // Arrange
      app.externalSystems.use(
        productRead(A_PRODUCT_ID, { location_id: 105 }),
        acceptedBarcode(),
      );
      const row = await app.store({ code: A_CODE, locationId: 106 });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The update sets the default location only when the
      // row had none.
      expect(result.locationId).toBe(106);
    });

    test.each([
      { barcode: A_CODE, code: A_CODE, name: 'the same code' },
      {
        barcode: 'ABC12345',
        code: 'abc12345',
        name: 'the code in another case',
      },
      {
        barcode: '123456789012',
        code: '0123456789012',
        name: 'the 12-digit form of the code',
      },
      {
        barcode: '0123456789012',
        code: '123456789012',
        name: 'the 13-digit form of the code',
      },
    ])(
      'adds no product barcode when the product has $name',
      async ({ barcode, code }) => {
        // Arrange
        // The test declares no write, so a write of the code fails the test.
        app.externalSystems.use(productWithBarcode(barcode));
        const row = await app.store({ code });

        // Act
        const result = await app.controller.update(
          { id: row.id },
          SET_THE_PRODUCT,
        );

        // Assert
        // Source: issue #88. The update adds the code when the product has no
        // barcode with that code, case ignored, both code forms.
        expect(result.productBarcodeId).toBeNull();
      },
    );

    test('adds no product barcode when the row has no code', async () => {
      // Arrange
      // The test declares no write, so a write of a code fails the test.
      app.externalSystems.use(productRead(A_PRODUCT_ID));
      const row = await app.store({ productId: 601 });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The update adds the code when the row has a code.
      expect(result).toMatchObject({
        productBarcodeId: null,
        productId: A_PRODUCT_ID,
      });
    });

    test('adds no product barcode when the body repeats the product of the row', async () => {
      // Arrange
      // The test declares no write, so a write of the code fails the test.
      app.externalSystems.use(productRead(A_PRODUCT_ID));
      const row = await app.store({ code: A_CODE, productId: A_PRODUCT_ID });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        SET_THE_PRODUCT,
      );

      // Assert
      // Source: issue #88. The writes run for a row that had no product, or
      // when the update changes the product.
      expect(result.productBarcodeId).toBeNull();
    });

    test('throws the unknown-id problem when the product is not active', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID, { active: 0 }));
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014. An id in the body that names nothing blocks the
      // change. Source: issue #88. The problem type is `/problems/unknown-id`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/unknown-id' },
      });
    });

    test('throws the unknown-id problem when Grocy refuses the product id', async () => {
      // Arrange
      app.externalSystems.use(
        http.get(productUrl(A_PRODUCT_ID), () =>
          grocyRefusal('No product has this id.'),
        ),
      );
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014. An id in the body that names nothing blocks the
      // change. Source: issue #88. The problem type is `/problems/unknown-id`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/unknown-id' },
      });
    });

    test('throws the unknown-id problem when the body repeats a product that is not active', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID, { active: 0 }));
      const row = await app.store({ code: A_CODE, productId: A_PRODUCT_ID });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014. An id in the body that names nothing blocks the
      // change. Source: issue #88. The problem type is `/problems/unknown-id`.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/unknown-id' },
      });
    });

    test('throws the grocy-refused problem when Grocy refuses the code', async () => {
      // Arrange
      app.externalSystems.use(
        productRead(A_PRODUCT_ID),
        http.post(PRODUCT_BARCODES_URL, () =>
          grocyRefusal('Another product has this code.'),
        ),
      );
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014 and issue #88. A refusal from Grocy is
      // `/problems/grocy-refused`, with the Grocy message as `detail` and in
      // the `grocy` field.
      await expect(call).rejects.toMatchObject({
        problem: {
          detail: 'Another product has this code.',
          grocy: { message: 'Another product has this code.', status: 400 },
          type: '/problems/grocy-refused',
        },
      });
    });

    test('stops at a Grocy refusal and leaves the row with no product', async () => {
      // Arrange
      // The row has an image and the test declares no download, so a next write
      // fails the test.
      app.externalSystems.use(
        productRead(A_PRODUCT_ID),
        http.post(PRODUCT_BARCODES_URL, () =>
          grocyRefusal('Another product has this code.'),
        ),
      );
      const row = await app.store({
        code: A_CODE,
        lookupResult: A_LOOKUP_RESULT,
      });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: issue #88. The update stops on the first failure with the Grocy
      // problem.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/grocy-refused' },
      });
      // Source: issue #88. The update stores the row after the Grocy writes.
      await expect(app.controller.read({ id: row.id })).resolves.toStrictEqual(
        row,
      );
    });

    test('throws the grocy-unavailable problem when Grocy answers 500 to the product read', async () => {
      // Arrange
      app.externalSystems.use(http.get(productUrl(A_PRODUCT_ID), grocyFailure));
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
    });

    test('throws the grocy-unavailable problem when Grocy answers 500 to the write of the code', async () => {
      // Arrange
      app.externalSystems.use(
        productRead(A_PRODUCT_ID),
        http.post(PRODUCT_BARCODES_URL, grocyFailure),
      );
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0014. When Grocy answers 500, the problem type is
      // `/problems/grocy-unavailable`.
      await expect(call).rejects.toMatchObject(GROCY_UNAVAILABLE);
    });
  });

  describe('with BARCODE_LOOKUP=on', () => {
    beforeEach(async () => {
      await app.start('on');
    });

    test('links the nutrition facts record of the code to the product and the product barcode', async () => {
      // Arrange
      // The worker makes the nutrition facts record of the code.
      app.externalSystems.use(
        unknownBarcode(A_CODE),
        http.get(`${OPEN_FACTS_URL}/api/v3/product/${A_CODE}`, () => {
          return HttpResponse.json({
            code: A_CODE,
            product: { product_name: 'Oat drink' },
            status: 'success',
          });
        }),
        productRead(A_PRODUCT_ID),
        acceptedBarcode(),
      );
      const created = await app.controller.create(
        { bookingType: 'purchase', code: A_CODE },
        app.request,
        app.response,
      );
      await app.worker.runNext();

      // Act
      await app.controller.update({ id: created.id }, SET_THE_PRODUCT);

      // Assert
      // Source: ADR 0011 and issue #88. An update that sets an existing product
      // links the record of that code to the product. The record is linked to
      // the product barcode and to the product. No operation of the Next API
      // reads the record, so this test reads the table.
      await expect(app.nutritionFacts.find()).resolves.toMatchObject([
        { productBarcodeId: A_BARCODE_ID, productId: A_PRODUCT_ID },
      ]);
    });
  });
});
