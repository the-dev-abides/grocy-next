import type { ListPendingScansResponse, ProductList } from '../api/next-api';

import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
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
import { App } from '../app';
import { store } from '../store';

// The Next API mock answers the HTTP calls inside the test process. It starts
// with `onUnhandledFrame: 'error'`, so a call that no test declared fails the
// test.
const api = setupServer();

// A render of the whole app at one route.
function renderAt(path: string): void {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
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
    // The shell polls the pending-scan list for the sidebar badge. The page
    // under test shows no pending scan, so the list is empty.
    const noPendingScans: ListPendingScansResponse = { items: [] };
    api.use(
      http.get('/api/v2/products', () => HttpResponse.json(body)),
      http.get('/api/v2/pending-scans', () =>
        HttpResponse.json(noPendingScans),
      ),
    );

    // Act
    renderAt('/stock');

    // Assert
    expect(await screen.findByText('2 products')).toBeDefined();
    expect(await screen.findByText('Coca-Cola Original 330 ml')).toBeDefined();
    expect(
      await screen.findByText('Philadelphia Original 150 g'),
    ).toBeDefined();
  });
});
