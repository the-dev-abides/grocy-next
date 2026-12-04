import type { components, paths } from '@grocy-next/shared-grocy-api';

// The builders of the fake Grocy answers for the tests of this library. Grocy sends every column of a row. Each builder makes one full Grocy row from the fields that a test sets. A test sets each field that it checks and each field that decides its result. Thus no test depends on a default of this file. This file is test code. Production code does not import it.

// The id ranges of the fake rows. Each Grocy table has its own range, so an id names one table only. A test then fails when the code checks an id against the wrong table.
//
// - Locations: 1 to 99. The Next API refuses the id 0.
// - Product groups: 100 to 199.
// - Products: 200 to 299.
// - Quantity units: 300 to 399.
// - Conversion rows: 400 to 499.
// - Stock entries: 500 to 599.
// - Stores: 600 to 699.
// - Resolved conversion rows: 700 to 799.

type Grocy = components['schemas'];

const ROW_CREATED = '2026-01-05 10:00:00';

// The Grocy OpenAPI document marks this field of the product details as
// deprecated. Grocy 4.7.1 sends it, so a full answer has it.
const DEPRECATED_DETAILS: { oldest_price: null } = { oldest_price: null };

// The answer of Grocy to the create of one row. Grocy sends the id as text.
export type GrocyCreated =
  paths['/objects/{entity}']['post']['responses'][200]['content']['application/json'];

// The fields that a test sets on a row of a master data table. The active
// flag decides if Grocy sends the row for the filter `active=1`.
type MasterDataFields<
  Row extends { active: number; id: number; name: string },
> = Partial<Row> & Pick<Row, 'active' | 'id' | 'name'>;

export function locationRow(
  fields: MasterDataFields<Grocy['Location']>,
): Grocy['Location'] {
  return {
    description: null,
    is_freezer: 0,
    row_created_timestamp: ROW_CREATED,
    ...fields,
  };
}

// The store is `shopping_locations` in Grocy.
export function storeRow(
  fields: MasterDataFields<Grocy['ShoppingLocation']>,
): Grocy['ShoppingLocation'] {
  return { description: null, row_created_timestamp: ROW_CREATED, ...fields };
}

export function productGroupRow(
  fields: MasterDataFields<Grocy['ProductGroup']>,
): Grocy['ProductGroup'] {
  return { description: null, row_created_timestamp: ROW_CREATED, ...fields };
}

export function quantityUnitRow(
  fields: MasterDataFields<Grocy['QuantityUnit']>,
): Grocy['QuantityUnit'] {
  return {
    description: null,
    name_plural: null,
    plural_forms: null,
    row_created_timestamp: ROW_CREATED,
    ...fields,
  };
}

// One row of the Grocy table `quantity_unit_conversions`. A row with no
// product is a household conversion.
export function conversionRow(
  fields: Pick<
    Grocy['QuantityUnitConversion'],
    'factor' | 'from_qu_id' | 'id' | 'product_id' | 'to_qu_id'
  >,
): Grocy['QuantityUnitConversion'] {
  return { row_created_timestamp: ROW_CREATED, ...fields };
}

// One row of the Grocy view `quantity_unit_conversions_resolved`. The Next
// API does not read the unit names and the path.
export function resolvedConversionRow(
  fields: Pick<
    Grocy['QuantityUnitConversionResolved'],
    'factor' | 'from_qu_id' | 'id' | 'product_id' | 'to_qu_id'
  >,
): Grocy['QuantityUnitConversionResolved'] {
  return {
    from_qu_name: 'From unit',
    from_qu_name_plural: null,
    path: `/${String(fields.from_qu_id)}/${String(fields.to_qu_id)}/`,
    to_qu_name: 'To unit',
    to_qu_name_plural: null,
    ...fields,
  };
}

export function productRow(
  fields: Partial<Grocy['Product']> & Pick<Grocy['Product'], 'id' | 'name'>,
): Grocy['Product'] {
  return {
    active: 1,
    auto_reprint_stock_label: 0,
    calories: null,
    cumulate_min_stock_amount_of_sub_products: 0,
    default_best_before_days: 0,
    default_best_before_days_after_freezing: 0,
    default_best_before_days_after_open: 0,
    default_best_before_days_after_thawing: 0,
    default_consume_location_id: null,
    default_purchase_price_type: 1,
    default_stock_label_type: 0,
    description: null,
    disable_open: 0,
    due_type: 1,
    enable_tare_weight_handling: 0,
    hide_on_stock_overview: 0,
    location_id: 1,
    min_stock_amount: 0,
    move_on_open: 0,
    no_own_stock: 0,
    not_check_stock_fulfillment_for_recipes: 0,
    parent_product_id: null,
    picture_file_name: null,
    product_group_id: null,
    qu_id_consume: 301,
    qu_id_price: 301,
    qu_id_purchase: 301,
    qu_id_stock: 301,
    quick_consume_amount: 1,
    quick_open_amount: 1,
    row_created_timestamp: ROW_CREATED,
    shopping_location_id: null,
    should_not_be_frozen: 0,
    tare_weight: 0,
    treat_opened_as_out_of_stock: 1,
    ...fields,
  };
}

// The answer of Grocy to the read of one product. The Next API reads the
// product row, the parent flag, the own stock, and the factor from the
// purchase unit to the stock unit. It does not read the location row and the
// unit rows of the answer. The parent flag decides if the product read also
// reads the stock of the sub-products, so each test sets it.
export function productDetails(
  fields: Partial<Grocy['ProductDetailsResponse']> &
    Pick<Grocy['ProductDetailsResponse'], 'has_childs' | 'product'>,
): Grocy['ProductDetailsResponse'] {
  const location = locationRow({
    active: 1,
    id: fields.product.location_id,
    name: 'Default location',
  });
  const stockUnit = quantityUnitRow({
    active: 1,
    id: fields.product.qu_id_stock,
    name: 'Stock unit',
  });
  const purchaseUnit = quantityUnitRow({
    active: 1,
    id: fields.product.qu_id_purchase,
    name: 'Purchase unit',
  });
  return {
    average_shelf_life_days: null,
    avg_price: null,
    current_price: null,
    default_consume_location: null,
    default_quantity_unit_consume: stockUnit,
    default_quantity_unit_purchase: purchaseUnit,
    default_shopping_location_id: null,
    is_aggregated_amount: 0,
    last_price: null,
    last_purchased: null,
    last_shopping_location_id: null,
    last_used: null,
    location,
    next_due_date: null,
    product_barcodes: [],
    qu_conversion_factor_price_to_stock: 1,
    qu_conversion_factor_purchase_to_stock: 1,
    quantity_unit_price: stockUnit,
    quantity_unit_stock: stockUnit,
    spoil_rate_percent: 0,
    stock_amount: 0,
    stock_amount_aggregated: 0,
    stock_amount_opened: 0,
    stock_amount_opened_aggregated: 0,
    stock_value: 0,
    ...DEPRECATED_DETAILS,
    ...fields,
  };
}

// One stock entry as the stock entries call of Grocy sends it.
export function stockEntryRow(
  fields: Partial<Grocy['StockNextUseEntry']> &
    Pick<Grocy['StockNextUseEntry'], 'id' | 'product_id' | 'stock_id'>,
): Grocy['StockNextUseEntry'] {
  return {
    amount: 1,
    best_before_date: null,
    location_id: null,
    note: null,
    open: 0,
    opened_date: null,
    price: null,
    priority: 0,
    purchased_date: null,
    row_created_timestamp: ROW_CREATED,
    shopping_location_id: null,
    ...fields,
  };
}
