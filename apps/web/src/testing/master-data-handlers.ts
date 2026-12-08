import { http, HttpResponse } from 'msw';

import type {
  Location,
  ProductGroup,
  ProductListItem,
  QuantityUnit,
  Store,
} from '../app/api/next-api';

interface MasterDataLists {
  locations?: readonly Location[];
  productGroups?: readonly ProductGroup[];
  products?: readonly ProductListItem[];
  quantityUnits?: readonly QuantityUnit[];
  stores?: readonly Store[];
}

// This function makes the fake Next API endpoints of the master data lists.
// Each list is empty, and a test gives a list when it needs one.
export function masterDataHandlers({
  locations = [],
  productGroups = [],
  products = [],
  quantityUnits = [],
  stores = [],
}: MasterDataLists = {}) {
  return [
    http.get('/api/v2/locations', () =>
      HttpResponse.json({ items: locations }),
    ),
    http.get('/api/v2/product-groups', () =>
      HttpResponse.json({ items: productGroups }),
    ),
    http.get('/api/v2/products', () => HttpResponse.json({ items: products })),
    http.get('/api/v2/quantity-units', () =>
      HttpResponse.json({ items: quantityUnits }),
    ),
    http.get('/api/v2/stores', () => HttpResponse.json({ items: stores })),
  ];
}
