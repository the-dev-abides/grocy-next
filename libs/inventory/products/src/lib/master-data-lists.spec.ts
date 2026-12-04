import type { components } from '@grocy-next/shared-grocy-api';

import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  locationRow,
  productGroupRow,
  quantityUnitRow,
  storeRow,
} from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

// The four master data lists have the same behaviour. Each line holds only
// what differs between the lists: the route, the Grocy address that the route
// reads, the builder of a Grocy row, and the first id of the id range of the
// Grocy table. Each test declares its own rows.
const LISTS = [
  {
    firstId: 1,
    grocyUrl: GROCY_URLS.locations,
    list: 'location',
    route: '/locations',
    row: locationRow,
  },
  {
    firstId: 601,
    grocyUrl: GROCY_URLS.stores,
    list: 'store',
    route: '/stores',
    row: storeRow,
  },
  {
    firstId: 101,
    grocyUrl: GROCY_URLS.productGroups,
    list: 'product group',
    route: '/product-groups',
    row: productGroupRow,
  },
  {
    firstId: 301,
    grocyUrl: GROCY_URLS.quantityUnits,
    list: 'quantity unit',
    route: '/quantity-units',
    row: quantityUnitRow,
  },
];

describe.each(LISTS)(
  'the $list list route',
  ({ firstId, grocyUrl, route, row }) => {
    it('lists every active row of the household', async () => {
      // Arrange
      // One name serves each of the four lists. The third row is not active.
      const rows = [
        row({ active: 1, id: firstId, name: 'First row' }),
        row({ active: 1, id: firstId + 1, name: 'Second row' }),
        row({ active: 0, id: firstId + 2, name: 'Inactive row' }),
      ];
      grocy.use(http.get(grocyUrl, answerRows(rows)));
      const express = await startApp();

      // Act
      const response = await inject(express, { method: 'GET', url: route });

      // Assert
      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual({
        items: [
          { id: firstId, name: 'First row' },
          { id: firstId + 1, name: 'Second row' },
        ],
      });
    });

    it('answers the Grocy unavailable problem when Grocy answers 500', async () => {
      // Arrange
      const failure: components['schemas']['Error500'] = {
        error_message: 'Database error',
      };
      grocy.use(
        http.get(grocyUrl, () => HttpResponse.json(failure, { status: 500 })),
      );
      const express = await startApp();

      // Act
      const response = await inject(express, { method: 'GET', url: route });

      // Assert
      expect(response.statusCode).toBe(502);
      expect(response.headers['content-type']).toBe('application/problem+json');
      expect(response.json()).toMatchObject({
        instance: route,
        status: 502,
        type: '/problems/grocy-unavailable',
      });
    });

    it('refuses a query field with the validation problem', async () => {
      // Arrange
      const express = await startApp();

      // Act
      const response = await inject(express, {
        method: 'GET',
        url: `${route}?name=Pantry`,
      });

      // Assert
      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toBe('application/problem+json');
      expect(response.json()).toMatchObject({
        errors: [{ message: 'unknown field', path: 'name' }],
        instance: route,
        status: 400,
        type: '/problems/validation',
      });
    });
  },
);
