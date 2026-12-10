import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import type { UpdatePendingScan } from '../api/next-api';

import { apiServer } from '../../testing/api-server';
import { masterDataHandlers } from '../../testing/master-data-handlers';
import {
  aPendingScan,
  aProduct,
  aProductListItem,
  aStockEntry,
} from '../../testing/next-api-rows';
import {
  listHandler,
  noConversionsHandler,
  productHandler,
  updateHandler,
} from '../../testing/pending-scan-handlers';
import { tableRow, tableRows } from '../../testing/review-queue-screen';
import { setupStore } from '../store';
import { ReviewQueuePage } from './review-queue-page';

// The time limit for the first draw of the table. The first draw in a spec
// file loads the code of the page. On a busy machine, this can take more than
// the default limit of one second.
const FIRST_DRAW_TIMEOUT = 5000;

// The page in a new store and a memory router. The function returns when the
// table shows.
async function renderPage() {
  render(
    <Provider store={setupStore()}>
      <MemoryRouter initialEntries={['/review-queue']}>
        <ReviewQueuePage />
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByRole(
    'table',
    { name: 'Pending scans' },
    { timeout: FIRST_DRAW_TIMEOUT },
  );
}

// The master data of the tests: one product, the Fridge and the Pantry, and
// the piece. The stock unit and the consume unit of the product are the
// piece, so an amount of a row is an amount in the stock unit.
function cheeseMasterData() {
  return masterDataHandlers({
    locations: [
      { id: 101, name: 'Fridge' },
      { id: 102, name: 'Pantry' },
    ],
    products: [aProductListItem({ id: 600, name: 'Cheese' })],
    quantityUnits: [{ id: 401, name: 'piece' }],
  });
}

// The texts of the stock entry lines under the name of a row.
async function stockEntryLines(row: HTMLElement): Promise<string[]> {
  const list = await within(row).findByRole('list', { name: 'Stock entries' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
}

describe('ReviewQueuePage', () => {
  test('a tap on the icon of a Consume row flips the row to a Transfer', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
      }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Cheese' })]),
      updateHandler(rows, bodies),
    );
    await renderPage();
    const row = await tableRow('Cheese');

    // Act
    await user.click(within(row).getByRole('button', { name: /^Consume/u }));

    // Assert
    // Source: issue #145 and ADR 0010. The flip is one update with the other
    // booking type, and no other field.
    await waitFor(() => {
      expect(bodies).toEqual([{ bookingType: 'transfer' }]);
    });
    // Source: issue #140, story 32. The row is then a Transfer row.
    expect(
      await within(await tableRow('Cheese')).findByRole('button', {
        name: /^Transfer/u,
      }),
    ).toBeInTheDocument();
  });

  test('a tap on the icon of a Transfer row flips the row to a Consume', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'transfer',
        id: 701,
        locationId: 101,
        productId: 600,
        toLocationId: 102,
      }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Cheese' })]),
      updateHandler(rows, bodies),
    );
    await renderPage();
    const row = await tableRow('Cheese');

    // Act
    await user.click(within(row).getByRole('button', { name: /^Transfer/u }));

    // Assert
    // Source: issue #145 and ADR 0010. The flip is one update with the other
    // booking type, and no other field.
    await waitFor(() => {
      expect(bodies).toEqual([{ bookingType: 'consume' }]);
    });
    // Source: issue #140, story 32. The row is then a Consume row.
    expect(
      await within(await tableRow('Cheese')).findByRole('button', {
        name: /^Consume/u,
      }),
    ).toBeInTheDocument();
  });

  test('the trash can on a Consume row turns the spoiled flag on', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
        spoiled: false,
      }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Cheese' })]),
      updateHandler(rows, bodies),
    );
    await renderPage();
    const row = await tableRow('Cheese');

    // Act
    await user.click(within(row).getByRole('button', { name: 'Spoiled' }));

    // Assert
    // Source: issue #146. The trash can sets the spoiled flag of the row.
    await waitFor(() => {
      expect(bodies).toEqual([{ spoiled: true }]);
    });
    // Source: issues #140 (story 18) and #146. The trash can shows that the
    // flag is on.
    await waitFor(async () => {
      expect(
        within(await tableRow('Cheese')).getByRole('button', {
          name: 'Spoiled',
        }),
      ).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test('the trash can on a spoiled Consume row turns the spoiled flag off', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
        spoiled: true,
      }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Cheese' })]),
      updateHandler(rows, bodies),
    );
    await renderPage();
    const row = await tableRow('Cheese');

    // Act
    await user.click(within(row).getByRole('button', { name: 'Spoiled' }));

    // Assert
    // Source: issue #166, story 79. The trash can toggles the spoiled flag,
    // so a second tap clears it.
    await waitFor(() => {
      expect(bodies).toEqual([{ spoiled: false }]);
    });
  });

  test('the stock entry lines show the stock entries that a Consume takes, in the Grocy consume order', async () => {
    // Arrange
    const rows = [
      aPendingScan({
        amount: 6,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
      }),
    ];
    const product = aProduct({
      consumeUnitId: 401,
      id: 600,
      name: 'Cheese',
      stockAmount: 9.25,
      stockEntries: [
        aStockEntry({
          amount: 4,
          dueDate: '2026-12-20',
          id: 901,
          locationId: 101,
          purchasedDate: '2026-11-01',
          stockId: 'later-bought',
        }),
        aStockEntry({
          amount: 0.25,
          dueDate: '2026-12-30',
          id: 902,
          locationId: 101,
          open: true,
          stockId: 'opened',
        }),
        aStockEntry({
          amount: 2,
          dueDate: '2026-12-10',
          id: 903,
          locationId: 101,
          stockId: 'earliest-due',
        }),
        aStockEntry({
          amount: 3,
          dueDate: '2026-12-20',
          id: 904,
          locationId: 101,
          purchasedDate: '2026-10-01',
          stockId: 'earlier-bought',
        }),
      ],
      stockUnitId: 401,
    });
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([product]),
    );

    // Act
    await renderPage();

    // Assert
    const lines = await stockEntryLines(await tableRow('Cheese'));
    // Source: issues #140 and #147, the Grocy consume order: the opened
    // entry first, then the earliest due date, then the earliest purchase
    // date. The amount of 6 takes 0.25, 2, and 3 in full, and 0.75 of the
    // last stock entry.
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/^0\.25 piece/u);
    expect(lines[1]).toMatch(/^2 piece/u);
    expect(lines[2]).toMatch(/^3 piece/u);
    expect(lines[3]).toMatch(/^0\.75 piece/u);
  });

  test('a newer Consume row sees the stock after an older row of the same product', async () => {
    // Arrange
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'consume',
        id: 702,
        locationId: 101,
        productId: 600,
        scannedAt: '2026-01-15T10:05:00.000Z',
      }),
      aPendingScan({
        amount: 1,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
        scannedAt: '2026-01-15T10:00:00.000Z',
      }),
    ];
    const product = aProduct({
      consumeUnitId: 401,
      id: 600,
      name: 'Cheese',
      stockAmount: 6.5,
      stockEntries: [
        aStockEntry({
          amount: 1.5,
          dueDate: '2026-12-10',
          id: 901,
          locationId: 101,
          stockId: 'first',
        }),
        aStockEntry({
          amount: 5,
          dueDate: '2026-12-20',
          id: 902,
          locationId: 101,
          stockId: 'second',
        }),
      ],
      stockUnitId: 401,
    });
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([product]),
    );

    // Act
    await renderPage();

    // Assert
    // Source: issue #166, story 67. The newest row is at the top.
    const [newer] = await tableRows();
    if (newer === undefined) {
      throw new Error('The table shows no rows.');
    }
    const lines = await stockEntryLines(newer);
    // Source: issues #140 (story 36) and #147. The older row takes 1 of the
    // first stock entry. The newer row takes the rest of 0.5, and then 0.5 of
    // the second stock entry.
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^0\.5 piece/u);
    expect(lines[1]).toMatch(/^0\.5 piece/u);
  });

  test('a Consume above the stock shows a warning with the stock, and stays ready', async () => {
    // Arrange
    const rows = [
      aPendingScan({
        amount: 5,
        bookingType: 'consume',
        id: 701,
        locationId: 101,
        productId: 600,
      }),
    ];
    const product = aProduct({
      consumeUnitId: 401,
      id: 600,
      name: 'Cheese',
      stockAmount: 2,
      stockEntries: [
        aStockEntry({
          amount: 1.5,
          dueDate: '2026-12-10',
          id: 901,
          locationId: 101,
          stockId: 'first',
        }),
        aStockEntry({
          amount: 0.5,
          dueDate: '2026-12-20',
          id: 902,
          locationId: 101,
          stockId: 'second',
        }),
      ],
      stockUnitId: 401,
    });
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([product]),
    );

    // Act
    await renderPage();

    // Assert
    const row = await tableRow('Cheese');
    const lines = await stockEntryLines(row);
    // Source: issues #140 (story 43) and #147. The two stock entry lines come
    // first. Then a warning names the stock that Grocy has: 2 piece.
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatch(/\b2 piece/u);
    // Source: issue #147. The state of the row stays "Ready", so the row has
    // the accept.
    expect(
      within(row).getByRole('button', { name: 'Accept' }),
    ).toBeInTheDocument();
  });

  test('a Transfer row with no "to" location has no accept', async () => {
    // Arrange
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'transfer',
        id: 701,
        locationId: 101,
        productId: 600,
        toLocationId: null,
      }),
    ];
    apiServer.use(
      ...cheeseMasterData(),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([aProduct({ id: 600, name: 'Cheese' })]),
    );

    // Act
    await renderPage();

    // Assert
    const row = await tableRow('Cheese');
    // Source: issues #140 (story 42) and #144. The row has the state
    // "Needs a 'to' location".
    expect(
      within(row).getAllByText("Needs a 'to' location")[0],
    ).toBeInTheDocument();
    // Source: issue #166, story 82, and issue #144. The accept of the row is
    // off.
    expect(
      within(row).queryByRole('button', { name: 'Accept' }),
    ).not.toBeInTheDocument();
  });
});
