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
    // Product 205 is a parent product, and product 206 is its sub-product. The
    // two products have the same stock unit.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 205, name: 'Yoghurt', qu_id_stock: 303 }),
      stock_amount: 1,
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 0,
        enable_tare_weight_handling: 0,
        id: 206,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 205,
        qu_id_stock: 303,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        amount: 1,
        id: 521,
        product_id: 205,
        stock_id: '69131a2b3ca01',
      }),
      stockEntryRow({
        amount: 4,
        best_before_date: '2026-12-10',
        id: 522,
        location_id: 2,
        open: 0,
        product_id: 206,
        purchased_date: '2026-11-20',
        stock_id: '69131a2b3ca5d',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/205`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/206`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/205/entries`,
        answerStockEntries(205, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/205',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: spec #88, the own stock; spec #140, the sub-product stock.
    expect(response.json()).toMatchObject({
      isParent: true,
      stockAmount: 1,
      stockEntries: [{ amount: 1, id: 521 }],
      subProductStockEntries: [
        {
          amount: 4,
          canBeOpened: true,
          dueDate: '2026-12-10',
          id: 522,
          locationId: 2,
          open: false,
          productId: 206,
          purchasedDate: '2026-11-20',
          stockId: '69131a2b3ca5d',
        },
      ],
    });
  });

  it('gives the amount of a sub-product stock entry in the stock unit of the parent product', async () => {
    // Arrange
    // The stock unit of the parent product is Litre, with the id 305. The stock
    // unit of the sub-product is Bottle, with the id 306. For the sub-product,
    // 1 Litre is 2 Bottle.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 208, name: 'Olive oil', qu_id_stock: 305 }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        id: 209,
        name: 'Bertolli Extra Virgin Olive Oil 500 ml',
        parent_product_id: 208,
        qu_id_stock: 306,
      }),
    });
    const resolvedConversions = [
      resolvedConversionRow({
        factor: 2,
        from_qu_id: 305,
        id: 751,
        product_id: 209,
        to_qu_id: 306,
      }),
      resolvedConversionRow({
        factor: 0.5,
        from_qu_id: 306,
        id: 752,
        product_id: 209,
        to_qu_id: 305,
      }),
    ];
    const stockEntries = [
      stockEntryRow({
        amount: 3,
        id: 523,
        product_id: 209,
        stock_id: '69131a2b3cb10',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/208`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/209`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows(resolvedConversions)),
      http.get(
        `${GROCY_URLS.stockProducts}/208/entries`,
        answerStockEntries(208, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/208',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: the Grocy consume research of ADR 0017. No spec gives it.
    // 3 Bottle are 1.5 Litre.
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ amount: 1.5, id: 523, productId: 209 }],
    });
  });

  it('keeps the amount of a sub-product stock entry when the sub-product has no conversion from the stock unit of the parent product', async () => {
    // Arrange
    // The stock units are different, and Grocy has no conversion between
    // them. Grocy then uses the amount with no change in a consume.
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 208, name: 'Olive oil', qu_id_stock: 305 }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        id: 209,
        name: 'Bertolli Extra Virgin Olive Oil 500 ml',
        parent_product_id: 208,
        qu_id_stock: 306,
      }),
    });
    const stockEntries = [
      stockEntryRow({
        amount: 3,
        id: 523,
        product_id: 209,
        stock_id: '69131a2b3cb10',
      }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/208`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/209`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/208/entries`,
        answerStockEntries(208, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/208',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: the Grocy consume research of ADR 0017. No spec gives it.
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ amount: 3, id: 523, productId: 209 }],
    });
  });

  it('shows that a stock entry of a sub-product with "cannot be opened" cannot be opened', async () => {
    // Arrange
    const parent = productDetails({
      has_childs: true,
      product: productRow({ disable_open: 0, id: 205, name: 'Yoghurt' }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 1,
        enable_tare_weight_handling: 0,
        id: 206,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 205,
      }),
    });
    const stockEntries = [
      stockEntryRow({ id: 522, product_id: 206, stock_id: '69131a2b3ca5d' }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/205`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/206`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/205/entries`,
        answerStockEntries(205, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/205',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ADR 0017, a product with "cannot be opened" gets no open.
    expect(response.json()).toMatchObject({
      canBeOpened: true,
      subProductStockEntries: [{ canBeOpened: false, id: 522 }],
    });
  });

  it('shows that a stock entry of a sub-product with tare weight handling cannot be opened', async () => {
    // Arrange
    const parent = productDetails({
      has_childs: true,
      product: productRow({ id: 205, name: 'Yoghurt' }),
    });
    const subProduct = productDetails({
      has_childs: false,
      product: productRow({
        disable_open: 0,
        enable_tare_weight_handling: 1,
        id: 206,
        name: 'Danone Activia Strawberry 125 g',
        parent_product_id: 205,
        tare_weight: 0.01,
      }),
    });
    const stockEntries = [
      stockEntryRow({ id: 522, product_id: 206, stock_id: '69131a2b3ca5d' }),
    ];
    grocy.use(
      http.get(`${GROCY_URLS.stockProducts}/205`, () =>
        HttpResponse.json(parent),
      ),
      http.get(`${GROCY_URLS.stockProducts}/206`, () =>
        HttpResponse.json(subProduct),
      ),
      http.get(GROCY_URLS.resolvedConversions, answerRows([])),
      http.get(
        `${GROCY_URLS.stockProducts}/205/entries`,
        answerStockEntries(205, stockEntries),
      ),
    );
    const express = await startApp();

    // Act
    const response = await inject(express, {
      method: 'GET',
      url: '/products/205',
    });

    // Assert
    // Source: ADR 0014, a read answers 200.
    expect(response.statusCode).toBe(200);
    // Source: ADR 0017, a tare weight product gets no open.
    expect(response.json()).toMatchObject({
      subProductStockEntries: [{ canBeOpened: false, id: 522 }],
    });
  });
});
