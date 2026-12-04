import type { components } from '@grocy-next/shared-grocy-api';

import { HttpResponse } from 'msw';

// The builders and the answers of the fake Grocy calls for the tests of this library. Grocy sends every column of a row. Each builder makes one full Grocy row from the fields that a test sets. A test sets each field that it checks and each field that decides its result. Thus no test depends on a default of this file. This file is test code. Production code does not import it.

// The id ranges of the fake rows. Each Grocy table has its own range, so an id names one table only. A test then fails when the code checks an id against the wrong table.
//
// - Locations: 1 to 99. The Next API refuses the id 0.
// - Products: 200 to 299.
// - Quantity units: 300 to 399.

type Grocy = components['schemas'];

const ROW_CREATED = '2026-01-05 10:00:00';

// The Grocy OpenAPI document marks this field of the product details as
// deprecated. Grocy 4.7.1 sends it, so a full answer has it.
const DEPRECATED_DETAILS: { oldest_price: null } = { oldest_price: null };

function locationRow(
  fields: Pick<Grocy['Location'], 'id' | 'name'>,
): Grocy['Location'] {
  return {
    active: 1,
    description: null,
    is_freezer: 0,
    row_created_timestamp: ROW_CREATED,
    ...fields,
  };
}

function quantityUnitRow(
  fields: Pick<Grocy['QuantityUnit'], 'id' | 'name'>,
): Grocy['QuantityUnit'] {
  return {
    active: 1,
    description: null,
    name_plural: null,
    plural_forms: null,
    row_created_timestamp: ROW_CREATED,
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

// The answer of Grocy to the read of one product. The review queue reads the
// product row, the parent flag, the product barcodes, the own stock, and the
// factor from the purchase unit to the stock unit. It does not read the
// location row and the unit rows of the answer.
export function productDetails(
  fields: Partial<Grocy['ProductDetailsResponse']> &
    Pick<Grocy['ProductDetailsResponse'], 'has_childs' | 'product'>,
): Grocy['ProductDetailsResponse'] {
  const location = locationRow({
    id: fields.product.location_id,
    name: 'Default location',
  });
  const stockUnit = quantityUnitRow({
    id: fields.product.qu_id_stock,
    name: 'Stock unit',
  });
  const purchaseUnit = quantityUnitRow({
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

// The mock answers the product read by barcode as Grocy does. Grocy sends the
// product details of the product that holds the barcode. For a barcode that
// no product holds, Grocy answers 400 with the error "Unknown barcode", as the
// Grocy OpenAPI document says.
export function answerProductsByBarcode(
  products: Readonly<Record<string, Grocy['ProductDetailsResponse']>>,
) {
  return ({ params }: { params: Record<string, unknown> }) => {
    const barcode = String(params['barcode']);
    const details = products[barcode];
    if (details === undefined) {
      const refusal: Grocy['Error400'] = { error_message: 'Unknown barcode' };
      return HttpResponse.json(refusal, { status: 400 });
    }
    return HttpResponse.json(details);
  };
}
