import type { components } from '@grocy-next/shared-grocy-api';

import {
  aCreatedObject,
  aGrocyError,
  aProduct,
  aProductBarcode,
  aProductDetailsResponse,
  aStockLogEntry,
  aUserSettings,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

type GrocySchemas = components['schemas'];

// The test configuration of the library sets this address. No real host has
// the name.
export const GROCY_URL = 'http://grocy.test/api';

export const PRODUCT_BARCODES_URL = `${GROCY_URL}/objects/product_barcodes`;

export function barcodeUrl(code: string): string {
  return `${GROCY_URL}/stock/products/by-barcode/${code}`;
}

export function productUrl(id: number): string {
  return `${GROCY_URL}/stock/products/${String(id)}`;
}

// The fake Grocy answer of a refusal: the status 400 with a message.
export function grocyRefusal(message: string) {
  return HttpResponse.json(aGrocyError(message), { status: 400 });
}

// The fake Grocy answer of a call that fails with the status 500.
export function grocyFailure() {
  return new HttpResponse(null, { status: 500 });
}

// The fake Grocy read of a code that no product barcode matches.
export function unknownBarcode(code: string) {
  return http.get(barcodeUrl(code), () =>
    grocyRefusal('No product has this barcode.'),
  );
}

// The fake Grocy read of a product by a code that one of its product barcodes
// matches. The default product barcode has the code and no defaults.
export function knownBarcode(
  code: string,
  product: Partial<GrocySchemas['Product']>,
  barcode: Partial<GrocySchemas['ProductBarcode']> = {},
) {
  return http.get(barcodeUrl(code), () => {
    return HttpResponse.json(
      aProductDetailsResponse({ product: aProduct(product) }, [
        aProductBarcode({ barcode: code, ...barcode }),
      ]),
    );
  });
}

// The fake Grocy read of one product by its id, with no product barcode.
export function productHandler(
  id: number,
  product: Partial<GrocySchemas['Product']> = {},
) {
  return http.get(productUrl(id), () => {
    return HttpResponse.json(
      aProductDetailsResponse({ product: aProduct({ ...product, id }) }),
    );
  });
}

// The fake Grocy write of a product barcode that Grocy accepts. The new row has
// the id 800.
export function acceptedBarcode() {
  return http.post(PRODUCT_BARCODES_URL, () =>
    HttpResponse.json(aCreatedObject(800)),
  );
}

// The fake Grocy read of the resolved conversions of a product. The product has
// one unit, so it has no conversion.
export function noConversions() {
  return http.get(
    `${GROCY_URL}/objects/quantity_unit_conversions_resolved`,
    () => HttpResponse.json([]),
  );
}

// The fake Grocy read of the resolved conversions of a product, with the rows
// that the test gives.
export function resolvedConversions(
  rows: GrocySchemas['QuantityUnitConversionResolved'][],
) {
  return http.get(
    `${GROCY_URL}/objects/quantity_unit_conversions_resolved`,
    () => HttpResponse.json(rows),
  );
}

// The fake Grocy read of the user settings. The two settings give the default
// consume amount.
export function userSettings(defaultAmount: number, isQuickAmountOn: boolean) {
  return http.get(`${GROCY_URL}/user/settings`, () =>
    HttpResponse.json(aUserSettings(defaultAmount, isQuickAmountOn)),
  );
}

// The fake Grocy purchase. It answers with the stock log rows.
export function purchaseHandler(
  productId: number,
  entries: GrocySchemas['StockLogEntry'][],
) {
  return http.post(`${productUrl(productId)}/add`, () =>
    HttpResponse.json(entries),
  );
}

// The fake Grocy inventory. It answers with the stock log rows.
export function inventoryHandler(
  productId: number,
  entries: GrocySchemas['StockLogEntry'][],
) {
  return http.post(`${productUrl(productId)}/inventory`, () =>
    HttpResponse.json(entries),
  );
}

// The fake Grocy booking at the address that the test gives. It puts each body
// that Grocy gets in the list of the test and answers with one stock log row.
export function recordBookingBodies(url: string, bodies: unknown[]) {
  return http.post(url, async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json([aStockLogEntry()]);
  });
}

// The fake Grocy read of the stock entries of a product, with the rows that
// the test gives.
export function stockEntriesHandler(
  productId: number,
  rows: GrocySchemas['StockEntry'][],
) {
  return http.get(`${productUrl(productId)}/entries`, () =>
    HttpResponse.json(rows),
  );
}

// The fake Grocy transfer. It answers with the stock log rows.
export function transferHandler(
  productId: number,
  entries: GrocySchemas['StockLogEntry'][],
) {
  return http.post(`${productUrl(productId)}/transfer`, () =>
    HttpResponse.json(entries),
  );
}
