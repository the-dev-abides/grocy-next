import type { components } from '@grocy-next/shared-grocy-api';

type GrocySchemas = components['schemas'];

// Each fake table has its own range of 100 ids, as ADR 0015 decided. Thus
// two ids never collide. `grocy-stock-rows.ts` holds the range 600 to 699 of
// the products, the range 700 to 799 of the stock log rows, the range 800 to
// 899 of the product barcodes, and the range 900 to 999 of the stock entries.
const ID_RANGE_STARTS = {
  location: 100,
  productGroup: 300,
  quantityUnit: 400,
  quantityUnitConversion: 500,
  store: 200,
} as const;

const RANGE_SIZE = 100;

// This function makes a row builder. The default row has the first id of the
// range. A builder refuses an id outside the range of its table.
export function rowBuilder<Row extends { id: number }>(defaults: Row) {
  return (overrides: Partial<Row> = {}): Row => {
    const row = { ...defaults, ...overrides };
    if (row.id < defaults.id || row.id >= defaults.id + RANGE_SIZE) {
      throw new RangeError(
        `The id ${String(row.id)} is outside the range that starts at ${String(defaults.id)}.`,
      );
    }
    return row;
  };
}

export const aLocation = rowBuilder<GrocySchemas['Location']>({
  active: 1,
  description: null,
  id: ID_RANGE_STARTS.location,
  is_freezer: 0,
  name: 'A location',
  row_created_timestamp: null,
});

export const aStore = rowBuilder<GrocySchemas['ShoppingLocation']>({
  active: 1,
  description: null,
  id: ID_RANGE_STARTS.store,
  name: 'A store',
  row_created_timestamp: null,
});

export const aProductGroup = rowBuilder<GrocySchemas['ProductGroup']>({
  active: 1,
  description: null,
  id: ID_RANGE_STARTS.productGroup,
  name: 'A product group',
  row_created_timestamp: null,
});

export const aQuantityUnit = rowBuilder<GrocySchemas['QuantityUnit']>({
  active: 1,
  description: null,
  id: ID_RANGE_STARTS.quantityUnit,
  name: 'A quantity unit',
  name_plural: null,
  plural_forms: null,
  row_created_timestamp: null,
});

export const aQuantityUnitConversion = rowBuilder<
  GrocySchemas['QuantityUnitConversion']
>({
  factor: 1,
  from_qu_id: ID_RANGE_STARTS.quantityUnit,
  id: ID_RANGE_STARTS.quantityUnitConversion,
  product_id: null,
  row_created_timestamp: null,
  to_qu_id: ID_RANGE_STARTS.quantityUnit + 1,
});
