// The columns of the Grocy tables and views that the products library reads
// through the objects endpoint, for the script `complete-grocy-spec.mjs`.
// The source of each list is the Grocy source at the tag `v4.7.1`. The
// comment at the top of that script gives the rules that apply to every
// column.
import {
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
The userfields of a row. The objects endpoint adds the field to each row of
a list only when the entity has a userfield. The read of one row sends
`null` when the row has no userfield value. The other answers do not send
the field. Each value is text, or `null` when the row has no value for that
userfield. Source: `controllers/Api/GenericEntityApiController.php`, and
`migrations/0178.sql` for the text column `userfield_values.value`.
@type {FieldList}
*/
export const USERFIELDS = [
  [
    'userfields',
    {
      additionalProperties: { type: ['string', 'null'] },
      description: 'Key/value pairs of userfields',
      type: ['object', 'null'],
    },
  ],
];

/**
The columns of the Grocy table `products`. The reference document does not
hold 15 of the 37 columns, for example `active`, `qu_id_consume`, and
`disable_open`. Grocy sends `null` for an empty description.
`min_stock_amount` and `calories` can hold a decimal value. Source:
`migrations/0207.sql` for the table, and `migrations/0210.sql`, `0212.sql`,
`0214.sql`, `0219.sql`, and `0248.sql` for the later columns.
@type {FieldList}
*/
export const PRODUCT_FIELDS = [
  ['active', INTEGER],
  ['auto_reprint_stock_label', INTEGER],
  ['calories', orNull(NUMBER)],
  ['cumulate_min_stock_amount_of_sub_products', orNull(INTEGER)],
  ['default_best_before_days', INTEGER],
  ['default_best_before_days_after_freezing', INTEGER],
  ['default_best_before_days_after_open', INTEGER],
  ['default_best_before_days_after_thawing', INTEGER],
  ['default_consume_location_id', orNull(INTEGER)],
  ['default_purchase_price_type', INTEGER],
  ['default_stock_label_type', INTEGER],
  ['description', orNull(TEXT)],
  ['disable_open', INTEGER],
  ['due_type', INTEGER],
  ['enable_tare_weight_handling', INTEGER],
  ['hide_on_stock_overview', INTEGER],
  ['id', INTEGER],
  ['location_id', INTEGER],
  ['min_stock_amount', NUMBER],
  ['move_on_open', INTEGER],
  ['name', TEXT],
  ['no_own_stock', INTEGER],
  ['not_check_stock_fulfillment_for_recipes', orNull(INTEGER)],
  ['parent_product_id', orNull(INTEGER)],
  ['picture_file_name', orNull(TEXT)],
  ['product_group_id', orNull(INTEGER)],
  ['qu_id_consume', orNull(INTEGER)],
  ['qu_id_price', orNull(INTEGER)],
  ['qu_id_purchase', INTEGER],
  ['qu_id_stock', INTEGER],
  ['quick_consume_amount', NUMBER],
  ['quick_open_amount', NUMBER],
  ['row_created_timestamp', TIMESTAMP],
  ['shopping_location_id', orNull(INTEGER)],
  ['should_not_be_frozen', INTEGER],
  ['tare_weight', NUMBER],
  ['treat_opened_as_out_of_stock', INTEGER],
];

/**
The columns of the Grocy tables `shopping_locations` and `product_groups`.
The tables `locations` and `quantity_units` have these columns and more.
Grocy sends `null` for an empty description. Source: `migrations/0099.sql`
and `migrations/0037.sql` for the two tables, and `migrations/0218.sql` for
`active`.
@type {FieldList}
*/
export const MASTER_DATA_FIELDS = [
  ['active', INTEGER],
  ['description', orNull(TEXT)],
  ['id', INTEGER],
  ['name', TEXT],
  ['row_created_timestamp', TIMESTAMP],
];

/**
The columns of the Grocy table `quantity_unit_conversions`. A household
conversion has `null` as its product. Source: `migrations/0082.sql`.
@type {FieldList}
*/
export const CONVERSION_FIELDS = [
  ['factor', NUMBER],
  ['from_qu_id', INTEGER],
  ['id', INTEGER],
  ['product_id', orNull(INTEGER)],
  ['row_created_timestamp', TIMESTAMP],
  ['to_qu_id', INTEGER],
];

/**
The columns of the Grocy view `quantity_unit_conversions_resolved`. The id
is always -1. Each row has a product. The plural name of a unit can be
`null`. Source: the newest definition of the view, in `migrations/0232.sql`.
@type {FieldList}
*/
export const RESOLVED_CONVERSION_FIELDS = [
  ['factor', NUMBER],
  ['from_qu_id', INTEGER],
  ['from_qu_name', TEXT],
  ['from_qu_name_plural', orNull(TEXT)],
  ['id', INTEGER],
  ['path', TEXT],
  ['product_id', INTEGER],
  ['to_qu_id', INTEGER],
  ['to_qu_name', TEXT],
  ['to_qu_name_plural', orNull(TEXT)],
];

/**
The columns of the Grocy table `product_barcodes`. The reference document
does not hold the id and the timestamp. The unit, the amount, the store, the
price, and the note can be `null`. Source: `migrations/0103.sql` for the
table, and `migrations/0123.sql` for `note`.
@type {FieldList}
*/
export const PRODUCT_BARCODE_FIELDS = [
  ['amount', orNull(NUMBER)],
  ['barcode', TEXT],
  ['id', INTEGER],
  ['last_price', orNull(NUMBER)],
  ['note', orNull(TEXT)],
  ['product_id', INTEGER],
  ['qu_id', orNull(INTEGER)],
  ['row_created_timestamp', TIMESTAMP],
  ['shopping_location_id', orNull(INTEGER)],
];

/**
The columns of the Grocy table `stock`. Grocy sends the amount and the price
as JSON numbers. The price, the dates, the note, the location, and the store
can be `null`. Source: `migrations/0049.sql` for the table, and
`migrations/0051.sql`, `0099.sql`, and `0178.sql` for the later columns.
@type {FieldList}
*/
export const STOCK_FIELDS = [
  ['amount', NUMBER],
  ['best_before_date', orNull(DATE)],
  ['id', INTEGER],
  ['location_id', orNull(INTEGER)],
  ['note', orNull(TEXT)],
  ['open', INTEGER],
  ['opened_date', orNull(DATE)],
  ['price', orNull(NUMBER)],
  ['product_id', INTEGER],
  ['purchased_date', orNull(DATE)],
  ['row_created_timestamp', TIMESTAMP],
  ['shopping_location_id', orNull(INTEGER)],
  ['stock_id', TEXT],
];
