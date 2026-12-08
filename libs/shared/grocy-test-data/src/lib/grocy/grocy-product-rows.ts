import type { components } from '@grocy-next/shared-grocy-api';

import {
  aLocation,
  aQuantityUnit,
  ID_RANGE_STARTS,
  rowBuilder,
} from './grocy-rows.ts';

type GrocySchemas = components['schemas'];

// The body of a Grocy refusal.
export function aGrocyError(message: string): GrocySchemas['Error400'] {
  return { error_message: message };
}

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
  location_id: ID_RANGE_STARTS.location,
  min_stock_amount: 0,
  move_on_open: 0,
  name: 'A product',
  no_own_stock: 0,
  not_check_stock_fulfillment_for_recipes: null,
  parent_product_id: null,
  picture_file_name: null,
  product_group_id: null,
  qu_id_consume: ID_RANGE_STARTS.quantityUnit,
  qu_id_price: ID_RANGE_STARTS.quantityUnit,
  qu_id_purchase: ID_RANGE_STARTS.quantityUnit,
  qu_id_stock: ID_RANGE_STARTS.quantityUnit,
  quick_consume_amount: 1,
  quick_open_amount: 1,
  row_created_timestamp: null,
  shopping_location_id: null,
  should_not_be_frozen: 0,
  tare_weight: 0,
  treat_opened_as_out_of_stock: 0,
});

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

// This builder makes the answer of a Grocy product details read. The answer
// holds one product and every product barcode of that product. The rows of
// the location and of the quantity units have the default values. A test sets
// the values that decide its result through the product and the barcodes. The
// answer leaves out the deprecated field `oldest_price`, because the lint bans
// a deprecated field and the client does not read it.
export function aProductDetailsResponse(
  product: GrocySchemas['Product'] = aProduct(),
  productBarcodes: GrocySchemas['ProductBarcode'][] = [],
): Omit<GrocySchemas['ProductDetailsResponse'], 'oldest_price'> {
  return {
    average_shelf_life_days: null,
    avg_price: null,
    current_price: null,
    default_consume_location: null,
    default_quantity_unit_consume: aQuantityUnit(),
    default_quantity_unit_purchase: aQuantityUnit(),
    default_shopping_location_id: null,
    has_childs: false,
    is_aggregated_amount: 0,
    last_price: null,
    last_purchased: null,
    last_shopping_location_id: null,
    last_used: null,
    location: aLocation(),
    next_due_date: null,
    product,
    product_barcodes: productBarcodes,
    qu_conversion_factor_price_to_stock: 1,
    qu_conversion_factor_purchase_to_stock: 1,
    quantity_unit_price: aQuantityUnit(),
    quantity_unit_stock: aQuantityUnit(),
    spoil_rate_percent: 0,
    stock_amount: 0,
    stock_amount_aggregated: 0,
    stock_amount_opened: 0,
    stock_amount_opened_aggregated: 0,
    stock_value: 0,
  };
}
