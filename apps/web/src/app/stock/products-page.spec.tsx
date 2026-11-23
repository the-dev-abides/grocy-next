import type { Problem, ProductList } from '../api/next-api';

import { render, screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Provider } from 'react-redux';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { cachedApi } from '../api/cache-tags';
import { store } from '../store';
import { ProductsPage } from './products-page';

// The Next API mock answers the HTTP calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a call that no test declared gets a
// network error and never reaches the real network.
const api = setupServer();

// A render of the product list page with the store. The page uses no router
// and no shell, so the test starts neither.
function renderProductsPage(): void {
  render(
    <Provider store={store}>
      <ProductsPage />
    </Provider>,
  );
}

describe('the product list page', () => {
  beforeAll(() => {
    api.listen({ onUnhandledFrame: 'error' });
  });

  beforeEach(() => {
    // The store is shared. The reset clears the API cache, so the cache of one
    // test never reaches the next test.
    store.dispatch(cachedApi.util.resetApiState());
  });

  afterEach(() => {
    api.resetHandlers();
  });

  afterAll(() => {
    api.close();
  });

  it('shows every product of the household', async () => {
    // Arrange
    const body: ProductList = {
      items: [
        { description: null, id: 1, name: 'Coca-Cola Original 330 ml' },
        { description: null, id: 2, name: 'Philadelphia Original 150 g' },
      ],
    };
    api.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    expect(await screen.findByText('2 products')).toBeDefined();
    expect(await screen.findByText('Coca-Cola Original 330 ml')).toBeDefined();
    expect(
      await screen.findByText('Philadelphia Original 150 g'),
    ).toBeDefined();
  });

  it('shows the description of a product that has one', async () => {
    // Arrange
    const body: ProductList = {
      items: [
        { description: 'Soft drink', id: 1, name: 'Coca-Cola Original 330 ml' },
      ],
    };
    api.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    expect(await screen.findByText('Soft drink')).toBeInstanceOf(HTMLElement);
  });

  it('shows the loading text until the product list arrives', async () => {
    // Arrange
    const body: ProductList = {
      items: [{ description: null, id: 1, name: 'Coca-Cola Original 330 ml' }],
    };
    // The Next API answers after this time, so the page waits for the list.
    const answerDelayMs = 100;
    api.use(
      http.get('/api/v2/products', async () => {
        await delay(answerDelayMs);
        return HttpResponse.json(body);
      }),
    );

    // Act
    renderProductsPage();

    // Assert
    expect(await screen.findByText('The product list loads.')).toBeInstanceOf(
      HTMLElement,
    );
    expect(await screen.findByText('Coca-Cola Original 330 ml')).toBeInstanceOf(
      HTMLElement,
    );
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
    api.use(
      http.get('/api/v2/products', () =>
        HttpResponse.json(grocyUnavailable, { status: 502 }),
      ),
    );

    // Act
    renderProductsPage();

    // Assert
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'The product list did not load. Check that the API runs and that Grocy answers.',
    );
  });

  it('says that Grocy has no products when the product list is empty', async () => {
    // Arrange
    const body: ProductList = { items: [] };
    api.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    expect(await screen.findByText('Grocy has no products.')).toBeInstanceOf(
      HTMLElement,
    );
  });
});
