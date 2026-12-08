import type { PendingScanToStore } from '../lib/storage/stored-pending-scan.ts';

// This builder makes one pending scan that is ready to store: an open Purchase
// row with no product, no lookup attempt, and no lookup result. A test sets
// the values that decide its result.
export function aPendingScanToStore(
  overrides: Partial<PendingScanToStore> = {},
): PendingScanToStore {
  return {
    amount: 1,
    bookingType: 'purchase',
    code: null,
    createdAt: '2026-01-01T00:00:00.000Z',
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
    scannedAt: '2026-01-01T00:00:00.000Z',
    spoiled: false,
    stockEntryId: null,
    storeId: null,
    toLocationId: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    writeInName: null,
    ...overrides,
  };
}
