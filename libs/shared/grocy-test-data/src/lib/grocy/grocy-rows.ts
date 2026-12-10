import type { components } from '@grocy-next/shared-grocy-api';

type GrocySchemas = components['schemas'];

// Each fake table has its own range of 100 ids, as ADR 0015 decided. Thus
// two ids never collide.
export const ID_RANGE_STARTS = {
  location: 100,
  product: 600,
  productBarcode: 800,
  productGroup: 300,
  quantityUnit: 400,
  quantityUnitConversion: 500,
  stockEntry: 900,
  stockLogEntry: 700,
  store: 200,
  transaction: 1000,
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

// One row of the Grocy view of the resolved conversions of a product. The view
// takes its ids from the conversion rows, so the builder uses their range.
export const aResolvedConversion = rowBuilder<
  GrocySchemas['QuantityUnitConversionResolved']
>({
  factor: 1,
  from_qu_id: ID_RANGE_STARTS.quantityUnit + 1,
  from_qu_name: 'A quantity unit',
  from_qu_name_plural: null,
  id: ID_RANGE_STARTS.quantityUnitConversion,
  path: '',
  product_id: ID_RANGE_STARTS.product,
  to_qu_id: ID_RANGE_STARTS.quantityUnit,
  to_qu_name: 'A quantity unit',
  to_qu_name_plural: null,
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
