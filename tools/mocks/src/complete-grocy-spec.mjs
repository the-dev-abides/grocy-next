// Grocy writes five entity enums and the server address into its OpenAPI
// document when it serves the document. The copy in the reference folder
// refers to the five schemas, but does not hold them, so a validator cannot
// load the copy. This script writes the copy with the five schemas, the
// server path, and one body fix into the Grocy mock folder. The Grocy mock
// starts after this script. The Grocy source of the five schemas and the
// server path is the method `DocumentationSpec` in
// `controllers/Api/OpenApiController.php`.
//
// The script also corrects the answer schemas that the products library
// reads. The reference document makes every field optional, gives some
// fields a wrong type, and does not hold some answers. The Grocy types of
// the tests come from the copy, so the copy must say what Grocy 4.7.1 sends.
// The source of each correction is the Grocy source at the tag `v4.7.1`.
// The file `correct-grocy-answers.mjs` holds the corrections. Each correction
// names its source file.
//
// These rules of Grocy 4.7.1 apply to every row of a table or a view:
//
// - Grocy sends a number as a JSON number, not as text. Grocy opens the
//   database with `PDO\Sqlite` and does not set `ATTR_STRINGIFY_FETCHES`, so
//   an integer value and a real value keep their type
//   (`services/DatabaseService.php`).
// - Grocy sends `null` for an empty text. Grocy sets `ATTR_ORACLE_NULLS` to
//   `NULL_EMPTY_STRING` (`services/DatabaseService.php`).
// - Grocy sends every column of the row, because it reads the row with
//   `SELECT *`. Thus every column is a required field.
// - A column can be `null` when its definition in `migrations/*.sql` does
//   not say `NOT NULL`.
//
// The script has no dependency. Run it with Node from any folder.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { correctGrocyAnswers } from './correct-grocy-answers.mjs';
import {
  bodySchemaOf,
  isRecord,
  pathsOf,
  REFERENCE_FILE,
  schemaNamed,
  schemasOf,
} from './grocy-document.mjs';

const OUTPUT_FILE = path.join(
  import.meta.dirname,
  '..',
  'grocy',
  'grocy-openapi.json',
);

/**
@param {unknown} value
@returns {value is string[]}
*/
function isStringList(value) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

/**
The `enum` list of one string schema.
@param {Record<string, unknown>} schemas
@param {string} name
@returns {string[]}
*/
function enumOf(schemas, name) {
  const schema = schemas[name];
  if (!isRecord(schema) || !isStringList(schema['enum'])) {
    throw new Error(
      `The schema "${name}" with an enum list is missing in ${REFERENCE_FILE}.`,
    );
  }
  return schema['enum'];
}

/**
One string schema with a sorted enum list and no repeated member. Grocy
starts each list from the schema `StringEnumTemplate`, whose one member is
the empty string, so the empty string stays in every list.
@param {string[]} template
@param {string[]} members
@returns {{ type: 'string', enum: string[] }}
*/
function enumSchema(template, members) {
  const unique = new Set(template);
  for (const member of members) {
    unique.add(member);
  }
  const sortedMembers = [...unique];
  sortedMembers.sort((left, right) => left.localeCompare(right));
  return { enum: sortedMembers, type: 'string' };
}

/**
Sets the server address to the Grocy API base path, as Grocy does. The
reference copy holds the placeholder `xxx`. The validator of the mock reads
the path of the server address, so a request to `/api/objects/products`
matches the path `/objects/products` of the document.
@param {unknown} document
@returns {void}
*/
function setServerPath(document) {
  if (!isRecord(document)) {
    throw new Error(`${REFERENCE_FILE} is not a JSON object.`);
  }
  document['servers'] = [{ url: '/api' }];
}

/**
Adds the five schemas as Grocy builds them. The fixture household has no user
entity, so the list with user entities equals the exposed entity list. Grocy
adds `stock` to the editable list with user entities by hand, because the
userfields of a stock entry are editable.
@param {Record<string, unknown>} schemas
@returns {void}
*/
function addEntitySchemas(schemas) {
  const template = enumOf(schemas, 'StringEnumTemplate');
  const exposed = enumOf(schemas, 'ExposedEntity');
  const notEditable = enumOf(schemas, 'ExposedEntityNoEdit');
  const notDeletable = enumOf(schemas, 'ExposedEntityNoDelete');
  const notListable = enumOf(schemas, 'ExposedEntityNoListing');
  const editable = exposed.filter((entity) => !notEditable.includes(entity));
  schemas['ExposedEntity_IncludingUserEntities'] = enumSchema(
    template,
    exposed,
  );
  schemas['ExposedEntity_NotIncludingNotEditable'] = enumSchema(
    template,
    editable,
  );
  schemas['ExposedEntity_IncludingUserEntities_NotIncludingNotEditable'] =
    enumSchema(template, [...editable, 'stock']);
  schemas['ExposedEntity_NotIncludingNotDeletable'] = enumSchema(
    template,
    exposed.filter((entity) => !notDeletable.includes(entity)),
  );
  schemas['ExposedEntity_NotIncludingNotListable'] = enumSchema(
    template,
    exposed.filter((entity) => !notListable.includes(entity)),
  );
}

/**
A copy of the shape that one member of a `oneOf` list refers to. A member
that is not a reference stays as it is.
@param {Record<string, unknown>} schemas
@param {unknown} member
@returns {unknown}
*/
function copyOfShape(schemas, member) {
  if (!isRecord(member) || typeof member['$ref'] !== 'string') {
    return member;
  }
  const name = member['$ref'].replace('#/components/schemas/', '');
  return structuredClone(schemaNamed(schemas, name));
}

/**
Changes the `oneOf` of the generic object create body and the generic object
update body to an `anyOf`. No entity shape of the Grocy document names a
required field or forbids an unknown field. Thus every body matches all nine
shapes, and a `oneOf` can never pass. Grocy itself checks the body against
the one entity of the path. With the `anyOf`, the validator still checks
that the body is an object with the field types of the shapes.

The function also puts a copy of each entity shape into the body. A create or an update sends only some fields of a row. The answer schemas get required fields after this function, and a body must not get them. Run this function before the answer corrections.
@param {Record<string, unknown>} paths
@param {Record<string, unknown>} schemas
@returns {void}
*/
function relaxObjectBodies(paths, schemas) {
  const operations = [
    { method: 'post', pathName: '/objects/{entity}' },
    { method: 'put', pathName: '/objects/{entity}/{objectId}' },
  ];
  for (const { method, pathName } of operations) {
    const schema = bodySchemaOf(paths, pathName, method);
    if (!Array.isArray(schema['oneOf'])) {
      throw new TypeError(
        `The ${method} body of ${pathName} has no oneOf list in ${REFERENCE_FILE}.`,
      );
    }
    schema['anyOf'] = schema['oneOf'].map((member) =>
      copyOfShape(schemas, member),
    );
    delete schema['oneOf'];
  }
}

/**
@type {unknown}
*/
const document = JSON.parse(readFileSync(REFERENCE_FILE, 'utf8'));
const schemas = schemasOf(document);
const paths = pathsOf(document);
addEntitySchemas(schemas);
setServerPath(document);
relaxObjectBodies(paths, schemas);
correctGrocyAnswers(paths, schemas);
writeFileSync(OUTPUT_FILE, `${JSON.stringify(document, null, 2)}\n`);
