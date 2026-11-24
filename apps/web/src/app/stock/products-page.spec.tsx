import type { Problem, ProductList } from '../api/next-api';

import { render, screen, within } from '@testing-library/react';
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

import { setupStore } from '../store';
import { ProductsPage } from './products-page';

// The Next API mock answers the HTTP calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a call that no test declared gets a
// network error and never reaches the real network.
const api = setupServer();

// Each call that no test declared. The page reads the network error of such a
// call as "the list did not load", so the test continues. Thus the check
// after each test fails the test when this list is not empty.
const undeclaredCalls: string[] = [];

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
  beforeAll(() => {
    api.listen({ onUnhandledFrame: 'error' });
    api.events.on('request:unhandled', ({ request }) => {
      undeclaredCalls.push(`${request.method} ${request.url}`);
    });
  });

  beforeEach(({ onTestFinished }) => {
    // This check runs after the page of the test is gone. A check in
    // `afterEach` stops the removal of the page when it throws, and the next
    // test then fails too.
    onTestFinished(() => {
      const calls = undeclaredCalls.splice(0);
      if (calls.length > 0) {
        throw new Error(
          `The test made calls that it did not declare: ${calls.join(', ')}`,
        );
      }
    });
  });

  afterEach(() => {
    api.resetHandlers();
  });

  afterAll(() => {
    api.close();
  });

  it('shows every product of the household in the order of the list', async () => {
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
    const items = await screen.findAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toStrictEqual([
      'Coca-Cola Original 330 ml',
      'Philadelphia Original 150 g',
    ]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Products',
    );
    expect(screen.getByText('2 products')).toBeInstanceOf(HTMLElement);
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
    const item = await screen.findByRole('listitem');
    expect(within(item).getByText('Soft drink')).toBeInstanceOf(HTMLElement);
  });

  it('shows the loading text while the product list is on its way', () => {
    // Arrange
    // The Next API never answers in this test.
    api.use(http.get('/api/v2/products', () => delay('infinite')));

    // Act
    renderProductsPage();

    // Assert
    expect(screen.getByText('The product list loads.')).toBeInstanceOf(
      HTMLElement,
    );
  });

  it('removes the loading text when the product list arrives', async () => {
    // Arrange
    const body: ProductList = {
      items: [{ description: null, id: 1, name: 'Coca-Cola Original 330 ml' }],
    };
    api.use(http.get('/api/v2/products', () => HttpResponse.json(body)));

    // Act
    renderProductsPage();

    // Assert
    await screen.findByRole('listitem');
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
