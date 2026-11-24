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
  it.each([
    { field: 'locationId', thing: 'location' },
    { field: 'productGroupId', thing: 'product group' },
    { field: 'stockUnitId', thing: 'stock unit' },
    { field: 'purchaseUnitId', thing: 'purchase unit' },
  ])(
    'answers the unknown-id problem when the $thing of the form names nothing in Grocy',
    async ({ field }) => {
      // Arrange
      const locations = [locationRow({ active: 1, id: 2, name: 'Pantry' })];
      const productGroups = [
        productGroupRow({ active: 1, id: 3, name: 'Canned food' }),
      ];
      const quantityUnits = [
        quantityUnitRow({ active: 1, id: 2, name: 'Pack' }),
        quantityUnitRow({ active: 1, id: 3, name: 'Can' }),
      ];
      grocy.use(
        http.get(GROCY_URLS.locations, answerRows(locations)),
        http.get(GROCY_URLS.productGroups, answerRows(productGroups)),
        http.get(GROCY_URLS.quantityUnits, answerRows(quantityUnits)),
      );
      const express = await startApp();

      // Act
      // No row of the household has the id 99.
      const response = await inject(express, {
        method: 'POST',
        payload: {
          locationId: 2,
          name: 'Heinz Beanz 4 x 415 g',
          productGroupId: 3,
          purchaseToStockFactor: 4,
          purchaseUnitId: 2,
          stockUnitId: 3,
          [field]: 99,
        },
        url: '/products',
      });

      // Assert
      expect(response.statusCode).toBe(422);
      expect(response.headers['content-type']).toBe('application/problem+json');
      expect(response.json()).toMatchObject({
        instance: '/products',
        status: 422,
        type: '/problems/unknown-id',
      });
    },
  );
});
