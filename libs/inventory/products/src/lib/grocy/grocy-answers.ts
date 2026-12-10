import type { GrocyRefusal } from '@grocy-next/shared-next-api';

import { PROBLEM_TYPES, ProblemException } from '@grocy-next/shared-next-api';
import { z } from 'zod';

// The answers of Grocy as the Grocy client reads them.
// This file holds the answer of one call and the number schema of the reads.
// It holds the shapes that the writes share and the tables that the client writes rows into.
// It also holds the problems of ADR 0014 that a refusal becomes.

// The answer of one Grocy call: the body that Grocy answered, or the
// refusal when Grocy answered 400 with `{"error_message": ...}`. Every other
// failure is the grocy-unavailable problem of ADR 0014 and does not come
// back as an answer.
export type GrocyAnswer =
  { data: null; grocy: GrocyRefusal } | { data: unknown; grocy: null };

// Grocy returns a number as a JSON string in many places. This schema
// coerces the string to a number.
export const grocyNumber = z.coerce.number();

// The texts that the Grocy function `BoolVal` reads as on.
const GROCY_ON_TEXTS = new Set(['true', '1', 'on']);

// Grocy writes a flag as a number, as text, as a boolean, or as `null`. A user
// setting that the user never changed comes from the Grocy defaults. A saved
// setting with an empty value comes as `null`. This schema reads a flag as the
// Grocy function `BoolVal` does. The flag is on when the text of the value,
// in lower case, is "true", "1", or "on". Every other value is off, and
// `null` is off.
export const grocyFlag = z
  .union([z.boolean(), z.number(), z.string(), z.null()])
  .transform((value) => GROCY_ON_TEXTS.has(String(value).toLowerCase()));

// The body of a Grocy refusal: 400 with the error message.
export const grocyErrorSchema = z.looseObject({ error_message: z.string() });
// The answer of a Grocy object create: the id of the new row.
const grocyCreatedSchema = z.looseObject({
  created_object_id: grocyNumber,
});

export function createdIdOf(data: unknown): { id: number } {
  return { id: grocyCreatedSchema.parse(data).created_object_id };
}

// The result of a Grocy object create: the id of the new row, or the refusal
// that Grocy answered with 400.
export type CreatedObjectResult =
  { grocy: GrocyRefusal; isRefused: true } | { id: number; isRefused: false };

// The Grocy tables that the client writes rows into.
export type GrocyWritableTable =
  'product_barcodes' | 'products' | 'quantity_unit_conversions';

// A Grocy refusal as the grocy-refused problem of ADR 0014.
export function grocyRefused(grocy: GrocyRefusal): ProblemException {
  return new ProblemException(PROBLEM_TYPES.grocyRefused, grocy.message, {
    grocy,
  });
}

// The body of an answer. A refusal is the grocy-refused problem.
export function dataOf(answer: GrocyAnswer): unknown {
  if (answer.grocy !== null) {
    throw grocyRefused(answer.grocy);
  }
  return answer.data;
}

// The result of a create or a booking: the refusal, or the value that the
// caller takes out of the body.
export function resultOf<Result>(
  answer: GrocyAnswer,
  valueOf: (data: unknown) => Result,
): (Result & { isRefused: false }) | { grocy: GrocyRefusal; isRefused: true } {
  return answer.grocy === null
    ? { ...valueOf(answer.data), isRefused: false }
    : { grocy: answer.grocy, isRefused: true };
}
