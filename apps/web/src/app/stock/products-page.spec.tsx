import type { Problem, ProductList } from '../api/next-api';

import { render, screen, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { nextApi, setUpNextApiMock } from '../../testing/next-api-mock';
import { setupStore } from '../store';
import { ProductsPage } from './products-page';

setUpNextApiMock();

// A render of the product list page with a new store. Thus the API cache of
// one test never reaches the next test. The page uses no router and no shell,
// so the test starts neither.
function renderProductsPage(): void {
  render(
    <Provider store={setupStore()}>
      <ProductsPage />
    </Provider>,
  );
}

describe('the product list page', () => {
  it('shows every product of the household in the order of the list', async () => {
    // Arrange
    const body: ProductList = {
      items: [
        { description: null, id: 201, name: 'Coca-Cola Original 330 ml' },
        { description: null, id: 202, name: 'Philadelphia Original 150 g' },
      ],
    };
    nextApi.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    const items = await screen.findAllByRole('listitem');
    // Source: test suite plan step 5, the names in the order of the answer.
    expect(items.map((item) => item.textContent)).toStrictEqual([
      'Coca-Cola Original 330 ml',
      'Philadelphia Original 150 g',
    ]);
    // Source: test suite plan step 5, the heading "Products".
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Products',
    );
    // Source: test suite plan step 5, the text "2 products".
    expect(screen.getByText('2 products')).toBeVisible();
  });

  it('shows the description of a product that has one', async () => {
    // Arrange
    const body: ProductList = {
      items: [
        {
          description: 'Soft drink',
          id: 201,
          name: 'Coca-Cola Original 330 ml',
        },
      ],
    };
    nextApi.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    const item = await screen.findByRole('listitem');
    // Source: test suite plan step 5, the description of the product.
    expect(within(item).getByText('Soft drink')).toBeVisible();
  });

  it('shows the loading text while the product list is on its way', () => {
    // Arrange
    // The Next API never answers in this test.
    nextApi.use(http.get('/api/v2/products', () => delay('infinite')));

    // Act
    renderProductsPage();

    // Assert
    // The test suite plan names this behaviour. No requirement or spec gives
    // the text.
    expect(screen.getByText('The product list loads.')).toBeVisible();
  });

  it('removes the loading text when the product list arrives', async () => {
    // Arrange
    const body: ProductList = {
      items: [
        { description: null, id: 201, name: 'Coca-Cola Original 330 ml' },
      ],
    };
    nextApi.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    await screen.findByRole('listitem');
    // The test suite plan names this behaviour. No requirement or spec gives
    // the text.
    expect(screen.queryByText('The product list loads.')).toBeNull();
  });

  it('shows an error message when the product list does not load', async () => {
    // Arrange
    const grocyUnavailable: Problem = {
      detail: 'Grocy did not answer.',
      instance: '/api/v2/products',
      status: 502,
      title: 'Grocy is unavailable',
      type: '/problems/grocy-unavailable',
    };
    nextApi.use(
      http.get('/api/v2/products', () =>
        HttpResponse.json(grocyUnavailable, { status: 502 }),
      ),
    );

    // Act
    renderProductsPage();

    // Assert
    const alert = await screen.findByRole('alert');
    // The test suite plan names this behaviour. No requirement or spec gives
    // the text.
    expect(alert.textContent).toBe(
      'The product list did not load. Check that the API runs and that Grocy answers.',
    );
  });

  it('says that Grocy has no products when the product list is empty', async () => {
    // Arrange
    const body: ProductList = { items: [] };
    nextApi.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    // The test suite plan names this behaviour. No requirement or spec gives
    // the text.
    expect(await screen.findByText('Grocy has no products.')).toBeVisible();
  });
});
