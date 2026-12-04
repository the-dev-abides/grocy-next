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

// The four master data lists have the same behaviour. Each line is one list:
// its route, the Grocy address that it reads, the rows that Grocy has, and
// the items that the route must answer. The third row of each list is not
// active.
const LISTS = [
  {
    grocyUrl: GROCY_URLS.locations,
    items: [
      { id: 1, name: 'Pantry' },
      { id: 2, name: 'Fridge' },
    ],
    list: 'location',
    route: '/locations',
    rows: [
      locationRow({ active: 1, id: 1, name: 'Pantry' }),
      locationRow({ active: 1, id: 2, name: 'Fridge' }),
      locationRow({ active: 0, id: 3, name: 'Garage' }),
    ],
  },
  {
    grocyUrl: GROCY_URLS.stores,
    items: [
      { id: 601, name: 'Supermarket' },
      { id: 602, name: 'Bakery' },
    ],
    list: 'store',
    route: '/stores',
    rows: [
      storeRow({ active: 1, id: 601, name: 'Supermarket' }),
      storeRow({ active: 1, id: 602, name: 'Bakery' }),
      storeRow({ active: 0, id: 603, name: 'Kiosk' }),
    ],
  },
  {
    grocyUrl: GROCY_URLS.productGroups,
    items: [
      { id: 101, name: 'Drinks' },
      { id: 102, name: 'Dairy' },
    ],
    list: 'product group',
    route: '/product-groups',
    rows: [
      productGroupRow({ active: 1, id: 101, name: 'Drinks' }),
      productGroupRow({ active: 1, id: 102, name: 'Dairy' }),
      productGroupRow({ active: 0, id: 103, name: 'Sweets' }),
    ],
  },
  {
    grocyUrl: GROCY_URLS.quantityUnits,
    items: [
      { id: 301, name: 'Piece' },
      { id: 302, name: 'Pack' },
    ],
    list: 'quantity unit',
    route: '/quantity-units',
    rows: [
      quantityUnitRow({ active: 1, id: 301, name: 'Piece' }),
      quantityUnitRow({ active: 1, id: 302, name: 'Pack' }),
      quantityUnitRow({ active: 0, id: 303, name: 'Crate' }),
    ],
  },
];

describe.each(LISTS)(
  'the $list list route',
  ({ grocyUrl, items, route, rows }) => {
    it('lists every active row of the household', async () => {
      // Arrange
      grocy.use(http.get(grocyUrl, answerRows(rows)));
      const express = await startApp();

      // Act
      const response = await inject(express, { method: 'GET', url: route });

      // Assert
      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual({ items });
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
