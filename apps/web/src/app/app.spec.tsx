import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import type { PendingScan } from './api/next-api';

import { apiServer } from '../testing/api-server';
import { masterDataHandlers } from '../testing/master-data-handlers';
import { aPendingScan } from '../testing/next-api-rows';
import { App } from './app';
import { setupStore } from './store';

// The fake pending scan list. It returns the rows of the test.
function listHandler(rows: readonly PendingScan[]) {
  return http.get('/api/v2/pending-scans', () =>
    HttpResponse.json({ items: rows }),
  );
}

// The app in a new store and a memory router, at the Stock page. The page is a
// different boundary. The test gives empty answers to its reads and checks
// nothing inside it.
function renderApp() {
  render(
    <Provider store={setupStore()}>
      <MemoryRouter initialEntries={['/stock']}>
        <App />
      </MemoryRouter>
    </Provider>,
  );
}

describe('App', () => {
  test('the review queue item in the sidebar shows the count of pending scans', async () => {
    // Arrange
    apiServer.use(
      ...masterDataHandlers(),
      listHandler([
        aPendingScan({ bookingType: 'purchase', id: 700 }),
        aPendingScan({ bookingType: 'inventory', id: 701 }),
        aPendingScan({ bookingType: 'consume', id: 702 }),
      ]),
    );

    // Act
    renderApp();

    // Assert
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    const reviewQueueItem = within(sidebar).getByRole('link', {
      name: /Review queue/u,
    });
    // Source: ADR 0013, issue #88 story 5, and spec #166 story 84. The review
    // queue item shows the count of pending scans as a badge.
    expect(await within(reviewQueueItem).findByText('3')).toBeInTheDocument();
  });
});
