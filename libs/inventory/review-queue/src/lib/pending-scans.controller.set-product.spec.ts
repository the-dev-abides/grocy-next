import {
  aProduct,
  aProductBarcode,
  aProductDetailsResponse,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

import {
  acceptedBarcode,
  grocyFailure,
  grocyRefusal,
  GROCY_URL,
  PRODUCT_BARCODES_URL,
  productHandler,
  productUrl,
} from '../testing/fake-grocy.ts';
import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const A_BARCODE_ID = 800;
const SET_THE_PRODUCT = { productId: A_PRODUCT_ID };
const IMAGE_URL = 'http://images.openfoodfacts.test/front.400.jpg';
const IMAGE_BYTES = [1, 2, 3];
const IMAGE = Uint8Array.from(IMAGE_BYTES).buffer;
const A_TIME = '2026-01-01T00:00:00.000Z';
const A_LOOKUP_RESULT = {
  brand: null,
  imageUrl: IMAGE_URL,
  name: 'Oat drink',
  netQuantity: null,
  netQuantityUnit: null,
  packageShapes: [],
  quantityText: null,
  service: 'Open Food Facts',
  sourceUrl: 'http://world.openfoodfacts.test/product',
};
const GROCY_UNAVAILABLE = {
  problem: { type: '/problems/grocy-unavailable' },
};
const PICTURE_UPLOAD_URL = `${GROCY_URL}/files/productpictures/:name`;
const PRODUCT_OBJECT_URL = `${GROCY_URL}/objects/products/${String(A_PRODUCT_ID)}`;

// The fake Grocy read of one product with one product barcode.
function productWithBarcode(barcode: string) {
  return http.get(productUrl(A_PRODUCT_ID), () => {
    return HttpResponse.json(
      aProductDetailsResponse({
        product: aProduct({ id: A_PRODUCT_ID }),
        product_barcodes: [aProductBarcode({ barcode })],
      }),
    );
  });
}

// The fake download of the front image from the Open Facts image host.
function imageDownload() {
  return http.get(IMAGE_URL, () => {
    return HttpResponse.arrayBuffer(IMAGE, {
      headers: { 'content-type': 'image/jpeg' },
    });
  });
}

// The fake Grocy picture upload and the fake Grocy update of the product. Each
// write that Grocy accepts goes in the list of the test.
function pictureWrites(uploads: number[][], names: unknown[]) {
  return [
    http.put(PICTURE_UPLOAD_URL, async ({ request }) => {
      uploads.push([...new Uint8Array(await request.arrayBuffer())]);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(PRODUCT_OBJECT_URL, async ({ request }) => {
      names.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

describe('PendingScansController update, a change of the product', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  beforeEach(async () => {
    await app.start('off');
  });

  test('writes the code to the product in Grocy', async () => {
    // Arrange
    const writes: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      http.post(PRODUCT_BARCODES_URL, async ({ request }) => {
        writes.push(await request.json());
        return HttpResponse.json({ created_object_id: '800' });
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
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    const row = await app.store({ code: A_CODE });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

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
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    const row = await app.store({ code: A_CODE });

    // Act
    await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: ADR 0014. The body of a change is the resource as stored.
    await expect(app.controller.read({ id: row.id })).resolves.toMatchObject({
      productBarcodeId: A_BARCODE_ID,
      productId: A_PRODUCT_ID,
    });
  });

  test('writes the code when the update changes the product of the row', async () => {
    // Arrange
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    const row = await app.store({ code: A_CODE, productId: 601 });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. The writes run for a `PATCH` that sets `productId` on
    // a row that had none, or changes it.
    expect(result.productBarcodeId).toBe(A_BARCODE_ID);
  });

  test('clears the write-in name and the unit', async () => {
    // Arrange
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    const row = await app.store({
      code: A_CODE,
      quantityUnitId: 400,
      writeInName: 'A name',
    });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. The update clears `writeInName` and sets
    // `quantityUnitId` to `null`.
    expect(result).toMatchObject({ quantityUnitId: null, writeInName: null });
  });

  test('sets the default location of the product when the row has no location', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, { location_id: 105 }),
      acceptedBarcode(),
    );
    const row = await app.store({ code: A_CODE });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. The update sets `locationId` to the product default
    // location when the row had none.
    expect(result.locationId).toBe(105);
  });

  test('keeps the location of the row', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, { location_id: 105 }),
      acceptedBarcode(),
    );
    const row = await app.store({ code: A_CODE, locationId: 106 });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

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
    app.externalSystems.use(productHandler(A_PRODUCT_ID));
    const row = await app.store({ productId: 601 });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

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
    app.externalSystems.use(productHandler(A_PRODUCT_ID));
    const row = await app.store({ code: A_CODE, productId: A_PRODUCT_ID });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. The writes run for a row that had no product, or
    // when the update changes the product.
    expect(result.productBarcodeId).toBeNull();
  });

  test('throws the unknown-id problem when the product is not active', async () => {
    // Arrange
    app.externalSystems.use(productHandler(A_PRODUCT_ID, { active: 0 }));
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

  test('throws the grocy-refused problem when Grocy refuses the code', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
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
      productHandler(A_PRODUCT_ID),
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
      productHandler(A_PRODUCT_ID),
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

  test('links the nutrition facts record of the code to the product and the product barcode', async () => {
    // Arrange
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    await app.nutritionFacts.save({
      additiveTags: [],
      allergenTags: [],
      analysisTags: [],
      code: A_CODE,
      createdAt: A_TIME,
      fetchedAt: A_TIME,
      licence: 'A licence',
      nutrientLevels: {},
      nutriments: {},
      service: 'Open Food Facts',
      sourceUrl: 'http://world.openfoodfacts.test/product',
      traceTags: [],
      updatedAt: A_TIME,
    });
    const row = await app.store({ code: A_CODE });

    // Act
    await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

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

describe('PendingScansController update, the product picture', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  test('uploads the lookup image and sets its name on the product', async () => {
    // Arrange
    const uploads: number[][] = [];
    const names: unknown[] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      acceptedBarcode(),
      imageDownload(),
      ...pictureWrites(uploads, names),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: ADR 0011 and issue #88. The server downloads the front image,
    // uploads it as a product picture, and sets the picture name on the
    // product.
    expect(uploads).toStrictEqual([IMAGE_BYTES]);
    // Source: issue #88. The update sets the picture name on the product.
    expect(names[0]).toHaveProperty('picture_file_name');
  });

  test('uploads the image of a download with the user agent of ADR 0011', async () => {
    // Arrange
    // Source: ADR 0011 and issue #88. The user agent is
    // `GrocyNext/<version> (https://github.com/the-dev-abides/grocy-next)`.
    // The test module gives the version 0.0.0. The fake gives the image only
    // for a download with this user agent.
    const uploads: number[][] = [];
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      acceptedBarcode(),
      http.get(IMAGE_URL, ({ request }) => {
        return request.headers.get('user-agent') ===
          'GrocyNext/0.0.0 (https://github.com/the-dev-abides/grocy-next)'
          ? HttpResponse.arrayBuffer(IMAGE)
          : new HttpResponse(null, { status: 404 });
      }),
      ...pictureWrites(uploads, []),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: ADR 0011 and issue #88, the user agent above.
    expect(uploads).toStrictEqual([IMAGE_BYTES]);
  });

  test('sets the product and downloads no image when the product has a picture', async () => {
    // Arrange
    // The test declares no download and no upload, so a call fails the test.
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID, { picture_file_name: 'a-picture.jpg' }),
      acceptedBarcode(),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: ADR 0011 and issue #88. The update sets the picture when the
    // product has none.
    expect(result.productId).toBe(A_PRODUCT_ID);
  });

  test('sets the product and downloads no image when the lookup has no image', async () => {
    // Arrange
    // The test declares no download and no upload, so a call fails the test.
    app.externalSystems.use(productHandler(A_PRODUCT_ID), acceptedBarcode());
    const row = await app.store({
      code: A_CODE,
      lookupResult: { ...A_LOOKUP_RESULT, imageUrl: null },
    });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. The update sets the picture when the lookup has an
    // image.
    expect(result.productId).toBe(A_PRODUCT_ID);
  });

  test('does not fail the update when the download fails', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      acceptedBarcode(),
      http.get(IMAGE_URL, grocyFailure),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. A download failure does not fail the update.
    expect(result.productId).toBe(A_PRODUCT_ID);
  });

  test('does not fail the update when the upload fails', async () => {
    // Arrange
    app.externalSystems.use(
      productHandler(A_PRODUCT_ID),
      acceptedBarcode(),
      imageDownload(),
      http.put(PICTURE_UPLOAD_URL, grocyFailure),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    const result = await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: issue #88. An upload failure does not fail the update.
    expect(result.productId).toBe(A_PRODUCT_ID);
  });
});
