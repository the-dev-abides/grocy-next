import type {
  LookupResult,
  PendingScan,
  Product,
  ProductListItem,
  StockEntry,
  SubProductStockEntry,
} from '../app/api/next-api';

// The builders of the fake rows of the Next API. Each fake table has its own
// range of 100 ids, as ADR 0015 decided. The library
// `@grocy-next/shared-grocy-test-data` uses the ranges below 600 for the rows
// of Grocy, and the same range holds the same table here: 400 to 499 for a
// quantity unit, 600 to 699 for a product, 700 to 799 for a pending scan, and
// 900 to 999 for a stock entry.
const QUANTITY_UNIT_ID = 400;
const PRODUCT_ID = 600;
const PENDING_SCAN_ID = 700;
const STOCK_ENTRY_ID = 900;

const SCAN_TIME = '2026-01-15T10:00:00.000Z';

// This function makes one row of the pending scan list. The default row is an
// Inventory row with no product and no lookup result. The create time and the
// scan time are the same, as on a new row.
export function aPendingScan(
  overrides: Partial<PendingScan> = {},
): PendingScan {
  return {
    amount: null,
    bookingType: 'inventory',
    code: '0000000000000',
    createdAt: SCAN_TIME,
    dueDate: null,
    error: null,
    id: PENDING_SCAN_ID,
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
    scannedAt: SCAN_TIME,
    spoiled: false,
    stockEntryId: null,
    storeId: null,
    toLocationId: null,
    updatedAt: SCAN_TIME,
    writeInName: null,
    ...overrides,
  };
}

// This function makes one lookup result of a pending scan. The default result
// has a name only: no brand, no quantity text, and no net quantity.
export function aLookupResult(
  overrides: Partial<LookupResult> = {},
): LookupResult {
  return {
    brand: null,
    imageUrl: null,
    name: 'A looked-up product',
    netQuantity: null,
    netQuantityUnit: null,
    packageShapes: [],
    quantityText: null,
    service: 'Open Food Facts',
    sourceUrl: 'https://world.openfoodfacts.org/product/0000000000000',
    ...overrides,
  };
}

// This function makes one answer of the product read.
export function aProduct(overrides: Partial<Product> = {}): Product {
  return {
    canBeOpened: true,
    consumeLocationId: null,
    consumeUnitId: QUANTITY_UNIT_ID,
    conversions: [],
    defaultDueDays: 0,
    description: null,
    hasPicture: false,
    id: PRODUCT_ID,
    isParent: false,
    locationId: null,
    minStockAmount: 0,
    name: 'A product',
    productGroupId: null,
    purchaseToStockFactor: 1,
    purchaseUnitId: QUANTITY_UNIT_ID,
    stockAmount: 0,
    stockEntries: [],
    stockUnitId: QUANTITY_UNIT_ID,
    subProductStockEntries: [],
    tareWeight: null,
    ...overrides,
  };
}

// This function makes one row of the product list.
export function aProductListItem(
  overrides: Partial<ProductListItem> = {},
): ProductListItem {
  return {
    description: null,
    id: PRODUCT_ID,
    name: 'A product',
    ...overrides,
  };
}

// This function makes one stock entry of the product read. The default stock
// entry is sealed, has the amount 1, and has no location and no dates.
export function aStockEntry(overrides: Partial<StockEntry> = {}): StockEntry {
  return {
    amount: 1,
    dueDate: null,
    id: STOCK_ENTRY_ID,
    locationId: null,
    open: false,
    purchasedDate: null,
    stockId: 'stock-entry',
    ...overrides,
  };
}

// This function makes one stock entry of a sub-product in the product read of
// a parent product. The default stock entry is sealed and can be opened.
export function aSubProductStockEntry(
  overrides: Partial<SubProductStockEntry> = {},
): SubProductStockEntry {
  return {
    ...aStockEntry(),
    canBeOpened: true,
    productId: PRODUCT_ID + 1,
    ...overrides,
  };
}
