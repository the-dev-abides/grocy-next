import { inject } from 'light-my-request';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import {
  productDetails,
  productRow,
  resolvedConversionRow,
  stockEntryRow,
} from '../testing/grocy/grocy-rows.ts';
import {
  answerRows,
  answerStockEntries,
  grocy,
  GROCY_URLS,
  setUpTestApp,
} from '../testing/test-app.ts';

const startApp = setUpTestApp();

describe('the sub-product stock of the product read', () => {
  it('gives the stock entries of the sub-products of a parent product apart from its own stock', async () => {
    // Arrange
    // Product 5 is a parent product, and product 6 is its sub-product. The
    // two products have the same stock unit.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 5, name: 'Yoghurt', qu_id_stock: 3 }),
      stock_amount: 1,
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 0,
        enable_tare_weight_handling: 0,
        id: 6,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 5,
        qu_id_stock: 3,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        amount: 1,
        id: 21,
        product_id: 5,
        stock_id: '69131a2b3ca01',
      }),
      stockEntryRow({
        amount: 4,
        best_before_date: '2026-12-10',
        id: 22,
        location_id: 2,
        open: 0,
        product_id: 6,
        purchased_date: '2026-11-20',
        stock_id: '69131a2b3ca5d',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/5`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/6`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/5/entries`,
        answerStockEntries(5, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/5',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      isParent: true,
      stockAmount: 1,
      stockEntries: [{ amount: 1, id: 21 }],
      subProductStockEntries: [
        {
          amount: 4,
          canBeOpened: true,
          dueDate: '2026-12-10',
          id: 22,
          locationId: 2,
          open: false,
          productId: 6,
          purchasedDate: '2026-11-20',
          stockId: '69131a2b3ca5d',
        },
      ],
    });
  });

  it('gives the amount of a sub-product stock entry in the stock unit of the parent product', async () => {
    // Arrange
    // The stock unit of the parent product is Litre, with the id 5. The stock
    // unit of the sub-product is Bottle, with the id 6. For the sub-product,
    // 1 Litre is 2 Bottle.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 8, name: 'Olive oil', qu_id_stock: 5 }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        id: 9,
        name: 'Bertolli Extra Virgin Olive Oil 500 ml',
        parent_product_id: 8,
        qu_id_stock: 6,
      }),
    });
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 2,
        from_qu_id: 5,
        id: 51,
        product_id: 9,
        to_qu_id: 6,
      }),
      resolvedConversionRow({
        factor: 0.5,
        from_qu_id: 6,
        id: 52,
        product_id: 9,
        to_qu_id: 5,
      }),
    ];
    const stockEntries = [
      stockEntryRow({
        amount: 3,
        id: 23,
        product_id: 9,
        stock_id: '69131a2b3cb10',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/8`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/9`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
      http.get(
        `${GROCY_URLS.stockProducts}/8/entries`,
        answerStockEntries(8, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/8',
    });

    // Assert
    // 3 Bottle are 1.5 Litre.
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ amount: 1.5, id: 23, productId: 9 }],
    });
  });

  it('keeps the amount of a sub-product stock entry when the sub-product has no conversion from the stock unit of the parent product', async () => {
    // Arrange
    // The stock units are different, and Grocy has no conversion between
    // them. Grocy then uses the amount with no change in a consume.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 8, name: 'Olive oil', qu_id_stock: 5 }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        id: 9,
        name: 'Bertolli Extra Virgin Olive Oil 500 ml',
        parent_product_id: 8,
        qu_id_stock: 6,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        amount: 3,
        id: 23,
        product_id: 9,
        stock_id: '69131a2b3cb10',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/8`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/9`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/8/entries`,
        answerStockEntries(8, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/8',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ amount: 3, id: 23, productId: 9 }],
    });
  });

  it('shows that a stock entry of a sub-product with "cannot be opened" cannot be opened', async () => {
    // Arrange
    const parent = productDetails({
      has_childs: true,
      product: productRow({ disable_open: 0, id: 5, name: 'Yoghurt' }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 1,
        enable_tare_weight_handling: 0,
        id: 6,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 5,
      }),
    });
    const stockEntries = [
      stockEntryRow({ id: 22, product_id: 6, stock_id: '69131a2b3ca5d' }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/5`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/6`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/5/entries`,
        answerStockEntries(5, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/5',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      canBeOpened: true,
      subProductStockEntries: [{ canBeOpened: false, id: 22 }],
    });
  });

  it('shows that a stock entry of a sub-product with tare weight handling cannot be opened', async () => {
    // Arrange
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 5, name: 'Yoghurt' }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 0,
        enable_tare_weight_handling: 1,
        id: 6,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 5,
        tare_weight: 0.01,
      }),
    });
    const stockEntries = [
      stockEntryRow({ id: 22, product_id: 6, stock_id: '69131a2b3ca5d' }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/5`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/6`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/5/entries`,
        answerStockEntries(5, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/5',
    });

    // Assert
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ canBeOpened: false, id: 22 }],
    });
  });
});
