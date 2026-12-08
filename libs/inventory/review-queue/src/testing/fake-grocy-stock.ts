import type { components } from '@grocy-next/shared-grocy-api';

import {
  aProduct,
  aProductDetailsResponse,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

type StockLogEntry = components['schemas']['StockLogEntry'];

// The test configuration of the library sets this address. No real host has
// the name.
export const GROCY_URL = 'http://grocy.test/api';

export function productUrl(productId: number): string {
  return `${GROCY_URL}/stock/products/${String(productId)}`;
}

export function barcodeUrl(code: string): string {
  return `${GROCY_URL}/stock/products/by-barcode/${code}`;
}

// The fake Grocy product read. It answers with one active product.
export function productHandler(productId: number) {
  return http.get(productUrl(productId), () => {
    return HttpResponse.json(
      aProductDetailsResponse({ product: aProduct({ id: productId }) }),
    );
  });
}

// The fake Grocy product read, when Grocy answers 500.
export function failingProductHandler(productId: number) {
  return http.get(
    productUrl(productId),
    () => new HttpResponse(null, { status: 500 }),
  );
}

// The fake Grocy read of the conversions of a product. The product has one
// unit, so it has no conversion.
export function noConversionsHandler() {
  return http.get(
    `${GROCY_URL}/objects/quantity_unit_conversions_resolved`,
    () => HttpResponse.json([]),
  );
}

// The fake Grocy purchase. It answers with the stock log rows.
export function purchaseHandler(productId: number, entries: StockLogEntry[]) {
  return http.post(`${productUrl(productId)}/add`, () =>
    HttpResponse.json(entries),
  );
}

// The fake Grocy transfer. It answers with the stock log rows.
export function transferHandler(productId: number, entries: StockLogEntry[]) {
  return http.post(`${productUrl(productId)}/transfer`, () =>
    HttpResponse.json(entries),
  );
}

// The fake Grocy read of a barcode, when Grocy answers 500.
export function failingBarcodeHandler(code: string) {
  return http.get(
    barcodeUrl(code),
    () => new HttpResponse(null, { status: 500 }),
  );
}
