// The field types of the Grocy answers, for the script
// `complete-grocy-spec.mjs`. The comment at the top of that script gives the
// rules of Grocy 4.7.1 that these types follow.

/**
The schema of one field: its JSON types, and its format when it has one.
@typedef {{ enum?: string[], format?: string, type: string | string[] }} FieldSchema
*/

/**
The fields of one answer: the name and the schema of each field. A Grocy field name has underscores, so the name is text here and not a property name of this script.
@typedef {[string, unknown][]} FieldList
*/

/**
@type {FieldSchema}
*/
export const INTEGER = { type: 'integer' };
/**
@type {FieldSchema}
*/
export const NUMBER = { type: 'number' };
/**
@type {FieldSchema}
*/
export const TEXT = { type: 'string' };
/**
@type {FieldSchema}
*/
export const BOOLEAN = { type: 'boolean' };
/**
A date as `YYYY-MM-DD`.
@type {FieldSchema}
*/
export const DATE = { format: 'date', type: 'string' };
// Grocy writes a timestamp as `YYYY-MM-DD HH:MM:SS` in local time. That is
// not the `date-time` format of OpenAPI, so a timestamp has no format here.
// A timestamp column has a default and no `NOT NULL`.
export const TIMESTAMP = orNull(TEXT);

/**
The same field, or `null`.
@param {FieldSchema} schema
@returns {FieldSchema}
*/
export function orNull(schema) {
  return { ...schema, type: [schema.type, 'null'].flat() };
}
