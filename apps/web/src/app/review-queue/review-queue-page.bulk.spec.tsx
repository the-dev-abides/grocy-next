import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import type { CreateBooking, UpdatePendingScan } from '../api/next-api';

import { apiServer } from '../../testing/api-server';
import { masterDataHandlers } from '../../testing/master-data-handlers';
import {
  aPendingScan,
  aProduct,
  aProductListItem,
} from '../../testing/next-api-rows';
import {
  acceptHandler,
  deleteHandler,
  listHandler,
  noConversionsHandler,
  productHandler,
  updateHandler,
} from '../../testing/pending-scan-handlers';
import {
  pickChoice,
  shownNames,
  tableRow,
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

// The fake that records the pending scan id of each booking, in the order of
// the calls. It gives no answer, so the next handler books the row.
function bookingOrderHandler(ids: number[]) {
  return http.post<never, CreateBooking>(
    '/api/v2/bookings',
    async ({ request }) => {
      const { pendingScanId } = await request.clone().json();
      ids.push(pendingScanId);
    },
  );
}

// The user opens the confirm of the bulk action and confirms it.
async function confirmBulk(
  user: ReturnType<typeof userEvent.setup>,
  action: string,
  confirm: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: action }));
  const dialog = await screen.findByRole('dialog', { name: action });
  await user.click(within(dialog).getByRole('button', { name: confirm }));
}

// The view switch keeps the choice in the browser. Each test starts with no
// choice.
afterEach(() => {
  localStorage.clear();
});

describe('ReviewQueuePage', () => {
  test('Accept all books only the rows that the filter shows', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 702,
        locationId: 102,
        productId: 601,
      }),
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 701,
        locationId: 101,
        productId: 600,
      }),
    ];
    const booked: number[] = [];
    apiServer.use(
      ...masterDataHandlers({
        locations: [
          { id: 101, name: 'Pantry' },
          { id: 102, name: 'Fridge' },
        ],
        products: [
          aProductListItem({ id: 600, name: 'Apples' }),
          aProductListItem({ id: 601, name: 'Bananas' }),
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([
        aProduct({ id: 600, name: 'Apples' }),
        aProduct({ id: 601, name: 'Bananas' }),
      ]),
      bookingOrderHandler(booked),
      acceptHandler(rows),
    );
    renderPage();
    await tableRow('Bananas');
    await pickChoice(user, 'Location', 'Pantry');

    // Act
    await confirmBulk(user, 'Accept all', 'Accept 1');

    // Assert
    // Source: issue #166, story 74, and issue #104. Accept all books the
    // rows that the filter shows.
    await waitFor(() => {
      expect(booked).toEqual([701]);
    });
    await pickChoice(user, 'Location', 'All locations');
    // Source: issue #166, story 74. The row that the filter hid stays.
    await waitFor(async () => {
      expect(await shownNames()).toEqual(['Bananas']);
    });
  });

  test('Reject all removes only the rows that the filter shows', async () => {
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
      deleteHandler(rows),
    );
    renderPage();
    await tableRow('Bananas');
    await pickChoice(user, 'Location', 'Pantry');

    // Act
    await confirmBulk(user, 'Reject all', 'Reject 1');

    // Assert
    await pickChoice(user, 'Location', 'All locations');
    // Source: issue #166, story 74, and issue #104. Reject all removes the
    // rows that the filter shows, and the hidden row stays.
    await waitFor(async () => {
      expect(await shownNames()).toEqual(['Bananas']);
    });
  });

  test('Accept all skips a row that is not ready and books the ready row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({ bookingType: 'purchase', id: 702, writeInName: 'Milk' }),
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 701,
        productId: 600,
      }),
    ];
    const booked: number[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Apples' })],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Apples' })]),
      bookingOrderHandler(booked),
      acceptHandler(rows),
    );
    renderPage();
    await tableRow('Apples');

    // Act
    await confirmBulk(user, 'Accept all', 'Accept 1');

    // Assert
    // Source: issue #166, story 75, and ADR 0010. Accept all sends only the
    // ready row.
    await waitFor(() => {
      expect(booked).toEqual([701]);
    });
    // Source: issue #166, story 75. The row with no product stays in the
    // queue.
    await waitFor(async () => {
      expect(await shownNames()).toEqual(['Milk']);
    });
  });

  // Bug: https://github.com/the-dev-abides/grocy-next/issues/184. Accept all
  // books the newest row first.
  test.fails('Accept all books the oldest row first', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 702,
        productId: 601,
        scannedAt: '2026-01-15T10:02:00.000Z',
      }),
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 701,
        productId: 600,
        scannedAt: '2026-01-15T10:01:00.000Z',
      }),
    ];
    const booked: number[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [
          aProductListItem({ id: 600, name: 'Apples' }),
          aProductListItem({ id: 601, name: 'Bananas' }),
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([
        aProduct({ id: 600, name: 'Apples' }),
        aProduct({ id: 601, name: 'Bananas' }),
      ]),
      bookingOrderHandler(booked),
      acceptHandler(rows),
    );
    renderPage();
    await tableRow('Bananas');

    // Act
    await confirmBulk(user, 'Accept all', 'Accept 2');

    // Assert
    // Source: issue #166, story 76. The bookings follow the order of the
    // scans: the row of 10:01 first, then the row of 10:02.
    await waitFor(() => {
      expect(booked).toHaveLength(2);
    });
    expect(booked).toEqual([701, 702]);
  });

  test('bulk edit sends only the set field, and only to the checked rows', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({ bookingType: 'purchase', id: 703, writeInName: 'Milk' }),
      aPendingScan({ bookingType: 'purchase', id: 702, writeInName: 'Eggs' }),
      aPendingScan({ bookingType: 'purchase', id: 701, writeInName: 'Bread' }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      noConversionsHandler(),
      listHandler(rows),
      updateHandler(rows, bodies),
    );
    renderPage();
    await user.click(
      within(await tableRow('Milk')).getByRole('checkbox', {
        name: 'Check Milk',
      }),
    );
    await user.click(
      within(await tableRow('Bread')).getByRole('checkbox', {
        name: 'Check Bread',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Bulk edit' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Note' }),
      'Market',
    );

    // Act
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));

    // Assert
    // Source: issue #166, story 77, and issue #104. Each update has only the
    // field that the user set.
    await waitFor(() => {
      expect(bodies).toEqual([{ note: 'Market' }, { note: 'Market' }]);
    });
    // Source: issue #166, story 77. Only the checked rows change.
    expect(rows.map(({ id, note }) => ({ id, note }))).toEqual([
      { id: 703, note: 'Market' },
      { id: 702, note: null },
      { id: 701, note: 'Market' },
    ]);
  });

  test('the view switch shows the cards, and Accept on a ready card books the row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        id: 701,
        productId: 600,
      }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Apples' })],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Apples' })]),
      acceptHandler(rows),
    );
    renderPage();
    await tableRow('Apples');
    await user.click(screen.getByRole('button', { name: 'Cards' }));
    const cards = await screen.findByRole('list', { name: 'Pending scans' });
    const card = await within(cards).findByRole('listitem');

    // Act
    await user.click(
      await within(card).findByRole('button', { name: 'Accept' }),
    );

    // Assert
    // Source: issue #166, story 78, and issue #105. The cards view replaces
    // the table.
    expect(
      screen.queryByRole('table', { name: 'Pending scans' }),
    ).not.toBeInTheDocument();
    // Source: issue #166, stories 72 and 78. The accepted row leaves the
    // queue.
    await waitFor(() => {
      expect(within(cards).queryAllByRole('checkbox')).toEqual([]);
    });
  });

  // Bug: https://github.com/the-dev-abides/grocy-next/issues/185. A card
  // enables the accept on a Transfer with no "to" location.
  test.fails(
    'a card of a Transfer with no "to" location has no accept',
    async () => {
      // Arrange
      const user = userEvent.setup();
      const rows = [
        aPendingScan({
          amount: 1,
          bookingType: 'transfer',
          id: 701,
          locationId: 101,
          productId: 600,
        }),
      ];
      apiServer.use(
        ...masterDataHandlers({
          locations: [{ id: 101, name: 'Pantry' }],
          products: [aProductListItem({ id: 600, name: 'Apples' })],
        }),
        noConversionsHandler(),
        listHandler(rows),
        productHandler([aProduct({ id: 600, name: 'Apples' })]),
      );
      renderPage();
      await tableRow('Apples');

      // Act
      await user.click(screen.getByRole('button', { name: 'Cards' }));

      // Assert
      const cards = await screen.findByRole('list', { name: 'Pending scans' });
      const card = await within(cards).findByRole('listitem');
      await within(card).findByRole('button', { name: 'Reject' });
      // Source: issue #166, story 82, and issue #144. A Transfer with no "to"
      // location has no accept in the cards.
      expect(
        within(card).queryByRole('button', { name: 'Accept' }),
      ).not.toBeInTheDocument();
    },
  );
});
