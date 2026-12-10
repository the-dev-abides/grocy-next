import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import { apiServer } from '../../testing/api-server';
import { masterDataHandlers } from '../../testing/master-data-handlers';
import {
  aPendingScan,
  aProduct,
  aProductListItem,
} from '../../testing/next-api-rows';
import {
  listHandler,
  noConversionsHandler,
  productHandler,
} from '../../testing/pending-scan-handlers';
import {
  pickChoice,
  shownNames,
  tableRow,
  tableRows,
} from '../../testing/review-queue-screen';
import { setupStore } from '../store';
import { ReviewQueuePage } from './review-queue-page';

// The page in a new store and a memory router.
function renderPage() {
  render(
    <Provider store={setupStore()}>
      <MemoryRouter initialEntries={['/review-queue']}>
        <ReviewQueuePage />
      </MemoryRouter>
    </Provider>,
  );
}

describe('ReviewQueuePage', () => {
  test('the queue lists the pending scans of all four booking types, newest first', async () => {
    // Arrange
    const rows = [
      aPendingScan({
        bookingType: 'transfer',
        id: 704,
        scannedAt: '2026-01-15T10:04:00.000Z',
        writeInName: 'Dates',
      }),
      aPendingScan({
        bookingType: 'consume',
        id: 703,
        scannedAt: '2026-01-15T10:03:00.000Z',
        writeInName: 'Cherries',
      }),
      aPendingScan({
        bookingType: 'inventory',
        id: 702,
        scannedAt: '2026-01-15T10:02:00.000Z',
        writeInName: 'Bananas',
      }),
      aPendingScan({
        bookingType: 'purchase',
        id: 701,
        scannedAt: '2026-01-15T10:01:00.000Z',
        writeInName: 'Apples',
      }),
    ];
    apiServer.use(
      ...masterDataHandlers(),
      noConversionsHandler(),
      listHandler(rows),
    );

    // Act
    renderPage();

    // Assert
    // Source: issue #166, story 67, and issue #99. The queue lists every
    // pending scan, most recent at the top.
    expect(await shownNames()).toEqual([
      'Dates',
      'Cherries',
      'Bananas',
      'Apples',
    ]);
    // Source: issue #166, story 67. The four booking types are in the queue.
    expect(await tableRow('Dates')).toHaveTextContent(/Transfer/u);
    expect(await tableRow('Cherries')).toHaveTextContent(/Consume/u);
    expect(await tableRow('Bananas')).toHaveTextContent(/Inventory/u);
    expect(await tableRow('Apples')).toHaveTextContent(/Purchase/u);
  });

  test('the booking type filter shows only the rows of that booking type', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({ bookingType: 'consume', id: 702, writeInName: 'Bananas' }),
      aPendingScan({ bookingType: 'purchase', id: 701, writeInName: 'Apples' }),
    ];
    apiServer.use(
      ...masterDataHandlers(),
      noConversionsHandler(),
      listHandler(rows),
    );
    renderPage();
    await tableRows();

    // Act
    await pickChoice(user, 'Booking type', 'Consume');

    // Assert
    // Source: issue #166, story 68. The filter limits the rows by booking
    // type.
    expect(await shownNames()).toEqual(['Bananas']);
  });

  test('the location filter shows only the rows of that location', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        bookingType: 'purchase',
        id: 702,
        locationId: 102,
        writeInName: 'Bananas',
      }),
      aPendingScan({
        bookingType: 'purchase',
        id: 701,
        locationId: 101,
        writeInName: 'Apples',
      }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        locations: [
          { id: 101, name: 'Pantry' },
          { id: 102, name: 'Fridge' },
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
    );
    renderPage();
    await tableRows();

    // Act
    await pickChoice(user, 'Location', 'Pantry');

    // Assert
    // Source: issue #166, story 68, and issue #104. The filter limits the
    // rows by location.
    expect(await shownNames()).toEqual(['Apples']);
  });

  test('the location filter shows a Transfer whose "to" location it names', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        bookingType: 'transfer',
        id: 702,
        locationId: 102,
        toLocationId: 101,
        writeInName: 'Cherries',
      }),
      aPendingScan({
        bookingType: 'purchase',
        id: 701,
        locationId: 102,
        writeInName: 'Bananas',
      }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        locations: [
          { id: 101, name: 'Pantry' },
          { id: 102, name: 'Fridge' },
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
    );
    renderPage();
    await tableRows();

    // Act
    await pickChoice(user, 'Location', 'Pantry');

    // Assert
    // Source: issue #166, story 69. The location filter matches a Transfer by
    // its "to" location.
    expect(await shownNames()).toEqual(['Cherries']);
  });

  test('the product group filter shows only the rows of that product group', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        bookingType: 'purchase',
        id: 702,
        productGroupId: 302,
        writeInName: 'Milk',
      }),
      aPendingScan({
        bookingType: 'purchase',
        id: 701,
        productGroupId: 301,
        writeInName: 'Apples',
      }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        productGroups: [
          { id: 301, name: 'Fruit' },
          { id: 302, name: 'Dairy' },
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
    );
    renderPage();
    await tableRows();

    // Act
    await pickChoice(user, 'Product group', 'Fruit');

    // Assert
    // Source: issue #166, story 68, and issue #104. The filter limits the
    // rows by product group.
    expect(await shownNames()).toEqual(['Apples']);
  });

  test('the state filter shows only the rows in that state', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 702,
        productId: 600,
      }),
      aPendingScan({ bookingType: 'purchase', id: 701, writeInName: 'Milk' }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Apples' })],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Apples' })]),
    );
    renderPage();
    await tableRow('Apples');

    // Act
    await pickChoice(user, 'State', 'Needs a product');

    // Assert
    // Source: issue #166, story 68, and issue #104. The filter limits the
    // rows by state. A row with no product needs a product.
    expect(await shownNames()).toEqual(['Milk']);
  });
});
