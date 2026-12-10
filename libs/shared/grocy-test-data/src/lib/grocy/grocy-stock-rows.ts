import type { components } from '@grocy-next/shared-grocy-api';

import {
  aLocation,
  aQuantityUnit,
  ID_RANGE_STARTS,
  rowBuilder,
} from './grocy-rows.ts';

type GrocySchemas = components['schemas'];

const A_LOCATION = aLocation();
const A_QUANTITY_UNIT = aQuantityUnit();

export const aProduct = rowBuilder<GrocySchemas['Product']>({
  active: 1,
  auto_reprint_stock_label: 0,
  calories: null,
  cumulate_min_stock_amount_of_sub_products: null,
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
  id: ID_RANGE_STARTS.product,
  location_id: A_LOCATION.id,
  min_stock_amount: 0,
  move_on_open: 0,
  name: 'A product',
  no_own_stock: 0,
  not_check_stock_fulfillment_for_recipes: null,
  parent_product_id: null,
  picture_file_name: null,
  product_group_id: null,
  qu_id_consume: A_QUANTITY_UNIT.id,
  qu_id_price: A_QUANTITY_UNIT.id,
  qu_id_purchase: A_QUANTITY_UNIT.id,
  qu_id_stock: A_QUANTITY_UNIT.id,
  quick_consume_amount: 1,
  quick_open_amount: 1,
  row_created_timestamp: null,
  shopping_location_id: null,
  should_not_be_frozen: 0,
  tare_weight: 0,
  treat_opened_as_out_of_stock: 0,
});

// This builder makes the answer of the Grocy product read. The default is an
// active product with one unit and no stock. The purchase unit and the stock
// unit are the same, so the factor between them is 1. The answer leaves out the
// deprecated field `oldest_price`, because the lint bans a deprecated field and
// the client does not read it.
type ProductDetailsAnswer = Omit<
  GrocySchemas['ProductDetailsResponse'],
  'oldest_price'
>;

export function aProductDetailsResponse(
  overrides: Partial<ProductDetailsAnswer> = {},
  productBarcodes: GrocySchemas['ProductBarcode'][] = [],
): ProductDetailsAnswer {
  return {
    average_shelf_life_days: null,
    avg_price: null,
    current_price: null,
    default_consume_location: null,
    default_quantity_unit_consume: A_QUANTITY_UNIT,
    default_quantity_unit_purchase: A_QUANTITY_UNIT,
    default_shopping_location_id: null,
    has_childs: false,
    is_aggregated_amount: 0,
    last_price: null,
    last_purchased: null,
    last_shopping_location_id: null,
    last_used: null,
    location: A_LOCATION,
    next_due_date: null,
    product: aProduct(),
    product_barcodes: productBarcodes,
    qu_conversion_factor_price_to_stock: 1,
    qu_conversion_factor_purchase_to_stock: 1,
    quantity_unit_price: A_QUANTITY_UNIT,
    quantity_unit_stock: A_QUANTITY_UNIT,
    spoil_rate_percent: 0,
    stock_amount: 0,
    stock_amount_aggregated: 0,
    stock_amount_opened: 0,
    stock_amount_opened_aggregated: 0,
    stock_value: 0,
    ...overrides,
  };
}

export const aProductBarcode = rowBuilder<GrocySchemas['ProductBarcode']>({
  amount: null,
  barcode: '7394376616037',
  id: ID_RANGE_STARTS.productBarcode,
  last_price: null,
  note: null,
  product_id: ID_RANGE_STARTS.product,
  qu_id: null,
  row_created_timestamp: null,
  shopping_location_id: null,
});

export const aStockEntry = rowBuilder<GrocySchemas['StockEntry']>({
  amount: 1,
  best_before_date: null,
  id: ID_RANGE_STARTS.stockEntry,
  location_id: A_LOCATION.id,
  note: null,
  open: 0,
  opened_date: null,
  price: null,
  product_id: ID_RANGE_STARTS.product,
  purchased_date: null,
  row_created_timestamp: null,
  shopping_location_id: null,
  stock_id: 'a-stock-id',
});

// The body of a Grocy refusal.
export function aGrocyError(message: string): GrocySchemas['Error400'] {
  return { error_message: message };
}

export const aStockLogEntry = rowBuilder<GrocySchemas['StockLogEntry']>({
  amount: 1,
  best_before_date: null,
  correlation_id: null,
  id: ID_RANGE_STARTS.stockLogEntry,
  location_id: A_LOCATION.id,
  note: null,
  opened_date: null,
  price: null,
  product_id: ID_RANGE_STARTS.product,
  purchased_date: null,
  recipe_id: null,
  row_created_timestamp: null,
  shopping_location_id: null,
  spoiled: 0,
  stock_id: 'a-stock-id',
  stock_row_id: null,
  transaction_id: String(ID_RANGE_STARTS.transaction),
  transaction_type: 'purchase',
  undone: 0,
  undone_timestamp: null,
  used_date: null,
  user_id: 1,
});

// The answer of a Grocy write that creates a row. Grocy gives the id as text.
export function aCreatedObject(id: number): { created_object_id: string } {
  return { created_object_id: String(id) };
}

// The answer of the Grocy read of the user settings. The two settings give the
// default consume amount.
export function aUserSettings(
  defaultAmount: number,
  isQuickAmountOn: boolean,
): {
  stock_default_consume_amount: number;
  stock_default_consume_amount_use_quick_consume_amount: boolean;
} {
  return {
    stock_default_consume_amount: defaultAmount,
    stock_default_consume_amount_use_quick_consume_amount: isQuickAmountOn,
  };
}
