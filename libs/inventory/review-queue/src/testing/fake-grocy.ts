import type { components } from '@grocy-next/shared-grocy-api';

import {
  aGrocyError,
  aProduct,
  aProductBarcode,
  aProductDetailsResponse,
  aProductDetailsWithBarcode,
} from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

type GrocySchemas = components['schemas'];

// The test configuration of the library sets this address. No real host has
// the name.
export const GROCY_API_URL = 'http://grocy.test/api';

export const PRODUCT_BARCODES_URL = `${GROCY_API_URL}/objects/product_barcodes`;

export function byBarcodeUrl(code: string): string {
  return `${GROCY_API_URL}/stock/products/by-barcode/${code}`;
}

export function productUrl(id: number): string {
  return `${GROCY_API_URL}/stock/products/${String(id)}`;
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
  return http.get(byBarcodeUrl(code), () =>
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
  return http.get(byBarcodeUrl(code), () => {
    return HttpResponse.json(
      aProductDetailsWithBarcode(
        aProduct(product),
        aProductBarcode({ barcode: code, ...barcode }),
      ),
    );
  });
}

// The fake Grocy read of one product by its id, with no product barcode.
export function productRead(
  id: number,
  product: Partial<GrocySchemas['Product']> = {},
) {
  return http.get(productUrl(id), () => {
    return HttpResponse.json(
      aProductDetailsResponse({ product: aProduct({ ...product, id }) }),
    );
  });
}
