// The corrections of the answer schemas that the products library reads, for
// the script `complete-grocy-spec.mjs`. The comment at the top of that script
// tells why the corrections exist. Each correction names the Grocy source
// file that proves it, at the tag `v4.7.1`.
import {
  answerSchemaOf,
  isRecord,
  REFERENCE_FILE,
  referenceTo,
  schemaNamed,
} from './grocy-document.mjs';
import { INTEGER, orNull, TEXT } from './grocy-field-types.mjs';
import {
  CONVERSION_FIELDS,
  MASTER_DATA_FIELDS,
  PRODUCT_BARCODE_FIELDS,
  PRODUCT_FIELDS,
  RESOLVED_CONVERSION_FIELDS,
  STOCK_FIELDS,
  USERFIELDS,
} from './grocy-row-fields.mjs';
import {
  PRODUCT_DETAILS_FIELDS,
  STOCK_LOG_FIELDS,
} from './grocy-stock-fields.mjs';

/**
@typedef {import('./grocy-field-types.mjs').FieldList} FieldList
*/

/**
The description and the deprecation mark of one field of the reference document.
@param {unknown} referenceField
@returns {Record<string, unknown>}
*/
function describedBy(referenceField) {
  /**
  @type {Record<string, unknown>}
  */
  const kept = {};
  if (isRecord(referenceField)) {
    for (const key of ['deprecated', 'description']) {
      if (referenceField[key] !== undefined) {
        kept[key] = referenceField[key];
      }
    }
  }
  return kept;
}

/**
One object schema with the true fields of a Grocy answer. Grocy sends every required field in each answer. A field keeps the description of the reference document.
@param {unknown} reference The schema of the reference document, or undefined.
@param {FieldList} requiredFields
@param {FieldList} optionalFields
@returns {Record<string, unknown>}
*/
function answerSchema(reference, requiredFields, optionalFields) {
  const referenceSchema = isRecord(reference) ? reference : {};
  const referenceProperties = isRecord(referenceSchema['properties'])
    ? referenceSchema['properties']
    : {};
  /**
  @type {Record<string, unknown>}
  */
  const properties = {};
  const fields = [...requiredFields, ...optionalFields];
  for (const [name, schema] of fields) {
    properties[name] = isRecord(schema)
      ? { ...describedBy(referenceProperties[name]), ...schema }
      : schema;
  }
  return {
    ...referenceSchema,
    properties,
    required: requiredFields.map(([name]) => name),
    type: 'object',
  };
}

/**
Corrects one schema that the reference document holds.
@param {Record<string, unknown>} schemas
@param {string} name
@param {FieldList} requiredFields
@param {FieldList} [optionalFields]
@returns {void}
*/
function correctSchema(schemas, name, requiredFields, optionalFields = []) {
  schemas[name] = answerSchema(
    schemaNamed(schemas, name),
    requiredFields,
    optionalFields,
  );
}

/**
Adds one schema that the reference document does not hold. If a later Grocy document holds the schema, the script stops, and a person compares the two.
@param {Record<string, unknown>} schemas
@param {string} name
@param {FieldList} requiredFields
@param {FieldList} [optionalFields]
@returns {void}
*/
function addSchema(schemas, name, requiredFields, optionalFields = []) {
  if (schemas[name] !== undefined) {
    throw new Error(
      `${REFERENCE_FILE} holds the schema "${name}" now. Compare it with the schema of this script.`,
    );
  }
  schemas[name] = answerSchema(undefined, requiredFields, optionalFields);
}

const OBJECTS_PATH = '/objects/{entity}';

/**
Corrects the row schemas of the objects endpoint, `GET /objects/{entity}`,
and adds the three row schemas that the reference document does not hold.
Grocy sends each row of the table or the view of the entity, with every
column. Source: the method `GetObjects` in
`controllers/Api/GenericEntityApiController.php`, and the migrations that
the comment of each field list names.
@param {Record<string, unknown>} schemas
@returns {void}
*/
function correctObjectRows(schemas) {
  correctSchema(schemas, 'Product', PRODUCT_FIELDS, USERFIELDS);
  // The table `locations`. Source: `migrations/0002.sql` for the table,
  // `migrations/0097.sql` for `is_freezer`, and `migrations/0218.sql` for
  // `active`.
  correctSchema(
    schemas,
    'Location',
    [...MASTER_DATA_FIELDS, ['is_freezer', INTEGER]],
    USERFIELDS,
  );
  correctSchema(schemas, 'ShoppingLocation', MASTER_DATA_FIELDS, USERFIELDS);
  addSchema(schemas, 'ProductGroup', MASTER_DATA_FIELDS, USERFIELDS);
  // The table `quantity_units`. The plural name can be `null`. Source:
  // `migrations/0003.sql` for the table, `migrations/0030.sql` and
  // `0067.sql` for the plural columns, and `migrations/0218.sql` for
  // `active`.
  correctSchema(
    schemas,
    'QuantityUnit',
    [
      ...MASTER_DATA_FIELDS,
      ['name_plural', orNull(TEXT)],
      ['plural_forms', orNull(TEXT)],
    ],
    USERFIELDS,
  );
  addSchema(schemas, 'QuantityUnitConversion', CONVERSION_FIELDS, USERFIELDS);
  addSchema(
    schemas,
    'QuantityUnitConversionResolved',
    RESOLVED_CONVERSION_FIELDS,
    USERFIELDS,
  );
  correctSchema(schemas, 'ProductBarcode', PRODUCT_BARCODE_FIELDS, USERFIELDS);
  correctSchema(schemas, 'StockEntry', STOCK_FIELDS, USERFIELDS);
}

/**
Adds the row schemas that the list of the objects endpoint does not name.
The reference document names nine row schemas in the answer of
`GET /objects/{entity}`. Grocy also answers the rows of the stores, the
product groups, the conversions, and the resolved conversions.
@param {Record<string, unknown>} paths
@returns {void}
*/
function addObjectRowSchemas(paths) {
  const answer = answerSchemaOf(paths, OBJECTS_PATH, 'get');
  const items = answer['items'];
  if (!isRecord(items) || !Array.isArray(items['oneOf'])) {
    throw new Error(
      `The get answer of ${OBJECTS_PATH} has no oneOf list in ${REFERENCE_FILE}.`,
    );
  }
  items['oneOf'].push(
    referenceTo('ShoppingLocation'),
    referenceTo('ProductGroup'),
    referenceTo('QuantityUnitConversion'),
    referenceTo('QuantityUnitConversionResolved'),
  );
}

/**
Corrects the answer of an object create, `POST /objects/{entity}`. Grocy
sends the id of the new row as text, for example `"12"`, because the PHP
method `PDO::lastInsertId` returns text. Source: the method `AddObject` in
`controllers/Api/GenericEntityApiController.php`.
@param {Record<string, unknown>} paths
@returns {void}
*/
function correctCreatedObjectAnswer(paths) {
  const answer = answerSchemaOf(paths, OBJECTS_PATH, 'post');
  Object.assign(
    answer,
    answerSchema(answer, [['created_object_id', TEXT]], []),
  );
}

/**
Corrects the answer of the stock entries call,
`GET /stock/products/{productId}/entries`. Grocy answers the rows of the
view `stock_next_use`. A row has the columns of the table `stock` and the
column `priority`. The reference document names the schema of the table,
which has no `priority`. Grocy adds no userfields to this answer. Source:
the method `GetProductStockEntries` in `services/StockService.php`, and the
view in `migrations/0200.sql`.
@param {Record<string, unknown>} paths
@param {Record<string, unknown>} schemas
@returns {void}
*/
function correctStockEntriesAnswer(paths, schemas) {
  addSchema(schemas, 'StockNextUseEntry', [
    ...STOCK_FIELDS,
    ['priority', INTEGER],
  ]);
  const answer = answerSchemaOf(
    paths,
    '/stock/products/{productId}/entries',
    'get',
  );
  answer['items'] = referenceTo('StockNextUseEntry');
}

/**
Corrects the answer of the user settings call, `GET /user/settings`. The
reference document says only "object". Grocy sends every setting of
`config-dist.php`, so the two settings that the products library reads are
always there. A setting that the user never saved has the value of
`config-dist.php`: the number 1 for the amount, and `false` for the flag. A
saved setting comes from a text column, so Grocy sends it as text, for
example `"2"` or `"1"`, or as `null` for an empty text. The answer holds
many more settings. Source: the method `GetUserSettings` in
`services/UsersService.php`, `config-dist.php`, and `migrations/0039.sql`
for the table `user_settings`.
@param {Record<string, unknown>} paths
@returns {void}
*/
function correctUserSettingsAnswer(paths) {
  const answer = answerSchemaOf(paths, '/user/settings', 'get');
  /**
  @type {FieldList}
  */
  const settings = [
    ['stock_default_consume_amount', { type: ['number', 'string', 'null'] }],
    [
      'stock_default_consume_amount_use_quick_consume_amount',
      { type: ['boolean', 'string', 'null'] },
    ],
  ];
  Object.assign(answer, answerSchema(answer, settings, []), {
    additionalProperties: true,
  });
}

/**
Corrects every answer schema that the products library reads.
@param {Record<string, unknown>} paths
@param {Record<string, unknown>} schemas
@returns {void}
*/
export function correctGrocyAnswers(paths, schemas) {
  correctObjectRows(schemas);
  addObjectRowSchemas(paths);
  correctCreatedObjectAnswer(paths);
  correctSchema(schemas, 'ProductDetailsResponse', PRODUCT_DETAILS_FIELDS);
  correctStockEntriesAnswer(paths, schemas);
  // The stock log rows of the transaction, which each booking call answers.
  // Source: the method `StockTransactions` in
  // `controllers/Api/StockApiController.php`.
  correctSchema(schemas, 'StockLogEntry', STOCK_LOG_FIELDS);
  correctUserSettingsAnswer(paths);
  // The body of a Grocy refusal, status 400. Grocy always sends the message.
  // Source: the method `GenericErrorResponse` in
  // `controllers/Api/BaseApiController.php`.
  correctSchema(schemas, 'Error400', [['error_message', TEXT]]);
}
