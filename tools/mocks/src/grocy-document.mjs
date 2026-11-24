// The reads of the parts of the Grocy OpenAPI document, for the script
// `complete-grocy-spec.mjs`. Each read stops the script with a clear message
// when the part is missing in the reference document.
import path from 'node:path';

const REPO_ROOT = path.join(import.meta.dirname, '..', '..', '..');
export const REFERENCE_FILE = path.join(
  REPO_ROOT,
  'docs',
  'reference',
  'grocy-openapi.json',
);

/**
@param {unknown} value
@returns {value is Record<string, unknown>}
*/
export function isRecord(value) {
  return typeof value === 'object' && value !== null;
}

/**
@param {unknown} document
@returns {Record<string, unknown>}
*/
export function schemasOf(document) {
  if (
    !isRecord(document) ||
    !isRecord(document['components']) ||
    !isRecord(document['components']['schemas'])
  ) {
    throw new Error(`${REFERENCE_FILE} has no components.schemas object.`);
  }
  return document['components']['schemas'];
}

/**
One schema of the reference document.
@param {Record<string, unknown>} schemas
@param {string} name
@returns {Record<string, unknown>}
*/
export function schemaNamed(schemas, name) {
  const schema = schemas[name];
  if (!isRecord(schema)) {
    throw new Error(`The schema "${name}" is missing in ${REFERENCE_FILE}.`);
  }
  return schema;
}

/**
@param {unknown} document
@returns {Record<string, unknown>}
*/
export function pathsOf(document) {
  if (!isRecord(document) || !isRecord(document['paths'])) {
    throw new Error(`${REFERENCE_FILE} has no paths object.`);
  }
  return document['paths'];
}

/**
The JSON schema of one request body or of one response.
@param {unknown} container
@returns {Record<string, unknown> | null}
*/
function jsonSchemaOf(container) {
  const content = isRecord(container) ? container['content'] : undefined;
  const json = isRecord(content) ? content['application/json'] : undefined;
  const schema = isRecord(json) ? json['schema'] : undefined;
  return isRecord(schema) ? schema : null;
}

/**
@param {Record<string, unknown>} paths
@param {string} pathName
@param {string} method
@returns {unknown}
*/
function operationOf(paths, pathName, method) {
  const pathItem = paths[pathName];
  return isRecord(pathItem) ? pathItem[method] : undefined;
}

/**
The JSON body schema of one operation.
@param {Record<string, unknown>} paths
@param {string} pathName
@param {string} method
@returns {Record<string, unknown>}
*/
export function bodySchemaOf(paths, pathName, method) {
  const operation = operationOf(paths, pathName, method);
  const schema = jsonSchemaOf(
    isRecord(operation) ? operation['requestBody'] : undefined,
  );
  if (schema === null) {
    throw new Error(
      `The ${method} body of ${pathName} is missing in ${REFERENCE_FILE}.`,
    );
  }
  return schema;
}

/**
The JSON schema of the 200 answer of one operation.
@param {Record<string, unknown>} paths
@param {string} pathName
@param {string} method
@returns {Record<string, unknown>}
*/
export function answerSchemaOf(paths, pathName, method) {
  const operation = operationOf(paths, pathName, method);
  const responses = isRecord(operation) ? operation['responses'] : undefined;
  const schema = jsonSchemaOf(
    isRecord(responses) ? responses['200'] : undefined,
  );
  if (schema === null) {
    throw new Error(
      `The ${method} answer of ${pathName} is missing in ${REFERENCE_FILE}.`,
    );
  }
  return schema;
}

/**
@param {string} name
@returns {{ $ref: string }}
*/
export function referenceTo(name) {
  return { $ref: `#/components/schemas/${name}` };
}
