import { http, HttpResponse } from 'msw';

import {
  GROCY_API_URL,
  grocyFailure,
  PRODUCT_BARCODES_URL,
  productRead,
} from '../testing/fake-grocy.ts';
import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const SET_THE_PRODUCT = { productId: A_PRODUCT_ID };
const IMAGE_URL = 'http://images.open-facts.test/front.400.jpg';
const IMAGE_BYTES = [1, 2, 3];
const IMAGE = Uint8Array.from(IMAGE_BYTES).buffer;
const A_LOOKUP_RESULT = {
  brand: null,
  imageUrl: IMAGE_URL,
  name: 'Oat drink',
  netQuantity: null,
  netQuantityUnit: null,
  packageShapes: [],
  quantityText: null,
  service: 'Open Food Facts',
  sourceUrl: 'http://open-facts.test/product',
};

// The fake Grocy write of a product barcode that Grocy accepts.
function acceptedBarcode() {
  return http.post(PRODUCT_BARCODES_URL, () =>
    HttpResponse.json({ created_object_id: 800 }),
  );
}

// The fake download of the front image from the Open Facts image host.
function imageDownload() {
  return http.get(IMAGE_URL, () => {
    return HttpResponse.arrayBuffer(IMAGE, {
      headers: { 'content-type': 'image/jpeg' },
    });
  });
}

const PICTURE_UPLOAD_URL = `${GROCY_API_URL}/files/productpictures/:name`;
const PRODUCT_OBJECT_URL = `${GROCY_API_URL}/objects/products/${String(A_PRODUCT_ID)}`;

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
      productRead(A_PRODUCT_ID),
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
    expect(names).toMatchObject([{ picture_file_name: expect.any(String) }]);
  });

  test('downloads the image with the user agent of ADR 0011', async () => {
    // Arrange
    const userAgents: (null | string)[] = [];
    app.externalSystems.use(
      productRead(A_PRODUCT_ID),
      acceptedBarcode(),
      http.get(IMAGE_URL, ({ request }) => {
        userAgents.push(request.headers.get('user-agent'));
        return HttpResponse.arrayBuffer(IMAGE);
      }),
      ...pictureWrites([], []),
    );
    const row = await app.store({
      code: A_CODE,
      lookupResult: A_LOOKUP_RESULT,
    });

    // Act
    await app.controller.update({ id: row.id }, SET_THE_PRODUCT);

    // Assert
    // Source: ADR 0011 and issue #88. The user agent is
    // `GrocyNext/<version> (https://github.com/the-dev-abides/grocy-next)`.
    // The test module gives the version 0.0.0.
    expect(userAgents).toStrictEqual([
      'GrocyNext/0.0.0 (https://github.com/the-dev-abides/grocy-next)',
    ]);
  });

  test('sets no picture when the product has a picture', async () => {
    // Arrange
    // The test declares no download and no upload, so a call fails the test.
    app.externalSystems.use(
      productRead(A_PRODUCT_ID, { picture_file_name: 'a-picture.jpg' }),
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

  test('sets no picture when the lookup has no image', async () => {
    // Arrange
    // The test declares no download and no upload, so a call fails the test.
    app.externalSystems.use(productRead(A_PRODUCT_ID), acceptedBarcode());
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
      productRead(A_PRODUCT_ID),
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
      productRead(A_PRODUCT_ID),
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
