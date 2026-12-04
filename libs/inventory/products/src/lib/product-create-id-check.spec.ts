import { inject } from 'light-my-request';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  locationRow,
  productGroupRow,
  quantityUnitRow,
} from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the id check of the product create', () => {
  // Each unknown id is in the id range of its table, and no row of the
  // household has it.
  it.each([
    { field: 'locationId', thing: 'location', unknownId: 99 },
    { field: 'productGroupId', thing: 'product group', unknownId: 199 },
    { field: 'stockUnitId', thing: 'stock unit', unknownId: 399 },
    { field: 'purchaseUnitId', thing: 'purchase unit', unknownId: 399 },
  ])(
    'answers the unknown-id problem when the $thing of the form names nothing in Grocy',
    async ({ field, unknownId }) => {
      // Arrange
      const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
      const productGroups = [
        productGroupRow({ active: 1, id: 103, name: 'Canned food' }),
      ];
      const quantityUnits = [
        quantityUnitRow({ active: 1, id: 302, name: 'Pack' }),
        quantityUnitRow({ active: 1, id: 303, name: 'Can' }),
      ];
      grocy.use(
        http.get(GROCY_URLS.locations, answerRows(locations)),
        http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
        http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      );
      const express = await startApp();

      // Act
      const response = await inject(express, {
        method: 'POST',
        payload: {
          locationId: 2,
          name: 'Heinz Beanz 4 x 415 g',
          productGroupId: 103,
          purchaseUnitId: 302,
          stockUnitId: 303,
          [field]: unknownId,
        },
        url: '/products',
      });

      // Assert
      // Source: ADR 0014, a 422 for an id in the body that names nothing.
      expect(response.statusCode).toBe(422);
      // Source: ADR 0014, an error has the type application/problem+json.
      expect(response.headers['content-type']).toBe('application/problem+json');
      // Source: spec #88, the type /problems/unknown-id.
      expect(response.json()).toMatchObject({
        instance: '/products',
        status: 422,
        type: '/problems/unknown-id',
      });
    },
  );
});
