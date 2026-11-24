// The fields of the answers of the Grocy stock API that the products library
// reads, for the script `complete-grocy-spec.mjs`. The source of each list is
// the Grocy source at the tag `v4.7.1`.
import { referenceTo } from './grocy-document.mjs';
import {
  BOOLEAN,
  DATE,
  INTEGER,
  NUMBER,
  orNull,
  TEXT,
  TIMESTAMP,
} from './grocy-field-types.mjs';

/**
@typedef {import('./grocy-field-types.mjs').FieldList} FieldList
*/

/**
The nine transaction types of a stock log row. The schema
`StockTransactionType` of the reference document holds four of them. The
request bodies use that schema, so it stays as it is. Source: the constants
`TRANSACTION_TYPE_*` in `services/StockService.php`.
*/
const STOCK_LOG_TRANSACTION_TYPES = [
  'consume',
  'inventory-correction',
  'product-opened',
  'purchase',
  'self-production',
  'stock-edit-new',
  'stock-edit-old',
  'transfer_from',
  'transfer_to',
];

/**
The columns of the Grocy table `stock_log`. The reference document does not
hold 10 of the 22 columns, for example `price`, `location_id`, and
`stock_row_id`. Grocy sends `spoiled` as the number 0 or 1, not as a
boolean. Source: `migrations/0157.sql` for the table, and
`migrations/0178.sql` for `note`.
@type {FieldList}
*/
export const STOCK_LOG_FIELDS = [
  ['amount', NUMBER],
  ['best_before_date', orNull(DATE)],
  ['correlation_id', orNull(TEXT)],
  ['id', INTEGER],
  ['location_id', orNull(INTEGER)],
  ['note', orNull(TEXT)],
  ['opened_date', orNull(DATE)],
  ['price', orNull(NUMBER)],
  ['product_id', INTEGER],
  ['purchased_date', orNull(DATE)],
  ['recipe_id', orNull(INTEGER)],
  ['row_created_timestamp', TIMESTAMP],
  ['shopping_location_id', orNull(INTEGER)],
  ['spoiled', INTEGER],
  ['stock_id', TEXT],
  ['stock_row_id', orNull(INTEGER)],
  ['transaction_id', orNull(TEXT)],
  ['transaction_type', { enum: STOCK_LOG_TRANSACTION_TYPES, type: 'string' }],
  ['undone', INTEGER],
  ['undone_timestamp', orNull(TEXT)],
  ['used_date', orNull(DATE)],
  ['user_id', INTEGER],
];

/**
The fields of the product details answer. Grocy builds the answer from the
product row, the product barcode rows, the view `uihelper_product_details`,
and the view `stock_current`. Grocy sends every field in each answer. A
date, a price, the last store, and the average shelf life can be `null`.
Grocy sets `default_consume_location` to `null` for a product with no
consume location. Grocy does not send `default_location`, which the
reference document names. Source: the method `GetProductDetails` in
`services/StockService.php`, and the two views in `migrations/0234.sql` and
`migrations/0233.sql`.
@type {FieldList}
*/
export const PRODUCT_DETAILS_FIELDS = [
  ['average_shelf_life_days', orNull(NUMBER)],
  ['avg_price', orNull(NUMBER)],
  ['current_price', orNull(NUMBER)],
  [
    'default_consume_location',
    { anyOf: [referenceTo('Location'), { type: 'null' }] },
  ],
  ['default_quantity_unit_consume', referenceTo('QuantityUnit')],
  ['default_quantity_unit_purchase', referenceTo('QuantityUnit')],
  ['default_shopping_location_id', orNull(INTEGER)],
  ['has_childs', BOOLEAN],
  ['is_aggregated_amount', INTEGER],
  ['last_price', orNull(NUMBER)],
  ['last_purchased', orNull(DATE)],
  ['last_shopping_location_id', orNull(INTEGER)],
  ['last_used', orNull(DATE)],
  ['location', referenceTo('Location')],
  ['next_due_date', orNull(DATE)],
  ['oldest_price', orNull(NUMBER)],
  ['product', referenceTo('Product')],
  ['product_barcodes', { items: referenceTo('ProductBarcode'), type: 'array' }],
  ['qu_conversion_factor_price_to_stock', NUMBER],
  ['qu_conversion_factor_purchase_to_stock', NUMBER],
  ['quantity_unit_price', referenceTo('QuantityUnit')],
  ['quantity_unit_stock', referenceTo('QuantityUnit')],
  ['spoil_rate_percent', NUMBER],
  ['stock_amount', NUMBER],
  ['stock_amount_aggregated', NUMBER],
  ['stock_amount_opened', NUMBER],
  ['stock_amount_opened_aggregated', NUMBER],
  ['stock_value', NUMBER],
];
