import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';

import type {
  CreatePendingScan,
  PendingScan,
  UpdatePendingScan,
} from '../api/next-api';

import { apiServer } from '../../testing/api-server';
import { masterDataHandlers } from '../../testing/master-data-handlers';
import { aPendingScan } from '../../testing/next-api-rows';
import { setupStore } from '../store';
import { ConsumeTransferScanPage } from './consume-transfer-scan-page';

const PENDING_SCANS_URL = '/api/v2/pending-scans';

// The fake pending scan list. It reads the rows of the test.
function listHandler(rows: readonly PendingScan[]) {
  return http.get(PENDING_SCANS_URL, () => HttpResponse.json({ items: rows }));
}

// The fake create call for the one code of `row`. The fake refuses a call
// that does not carry the code, the booking type, and the "to" location of
// `row`. Thus a row shows only when the screen sent these values.
function createHandler(rows: PendingScan[], row: PendingScan) {
  return http.post<never, CreatePendingScan>(
    PENDING_SCANS_URL,
    async ({ request }) => {
      const body = await request.json();
      if (
        (body.code ?? null) !== row.code ||
        body.bookingType !== row.bookingType ||
        (body.toLocationId ?? null) !== row.toLocationId
      ) {
        return new HttpResponse(null, { status: 400 });
      }
      rows.push(row);
      return HttpResponse.json(row, { status: 201 });
    },
  );
}

// The fake update call. It changes the row in the rows of the test.
function updateHandler(rows: readonly PendingScan[]) {
  return http.patch<{ id: string }, UpdatePendingScan>(
    `${PENDING_SCANS_URL}/:id`,
    async ({ params, request }) => {
      const row = rows.find(({ id }) => String(id) === params.id);
      if (row === undefined) {
        return new HttpResponse(null, { status: 404 });
      }
      Object.assign(row, await request.json());
      return HttpResponse.json(row);
    },
  );
}

// The page in a new store and a memory router.
function renderPage() {
  render(
    <Provider store={setupStore()}>
      <MemoryRouter initialEntries={['/scan/consume-transfer']}>
        <Routes>
          <Route
            path="/scan/consume-transfer"
            element={<ConsumeTransferScanPage />}
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

// The screen has two fields with the label "Code": one for a phone and one
// from the `lg` width up. CSS hides one of them in a browser, but jsdom does
// not load the CSS. Both fields do the same work, so the tests use the first.
function codeField(): HTMLElement {
  const [field] = screen.getAllByRole('textbox', { name: 'Code' });
  if (field === undefined) {
    throw new Error('The page has no field with the label "Code".');
  }
  return field;
}

function scanSessionList(): HTMLElement {
  return screen.getByRole('list', { name: 'Scans of this session' });
}

describe('ConsumeTransferScanPage', () => {
  test('a typed code makes a Consume row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ bookingType: 'consume', code: '4011', amount: 1 }),
      ),
    );
    renderPage();

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #142. A typed code on this screen becomes a Consume
    // pending scan, and the row shows. The fake create call takes only a
    // Consume.
    expect(await within(list).findByText('4011')).toBeInTheDocument();
    // Source: issue #140, story 17. Only a Consume row has the trash can.
    expect(
      within(list).getByRole('button', { name: 'Spoiled' }),
    ).toBeInTheDocument();
  });

  test('a scan after the switch moves to Transfer makes a Transfer row to the chosen "to" location', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({ locations: [{ id: 100, name: 'Freezer' }] }),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          amount: 1,
          bookingType: 'transfer',
          code: '4011',
          toLocationId: 100,
        }),
      ),
    );
    renderPage();
    await user.click(screen.getByRole('radio', { name: 'Transfer' }));
    await user.click(await screen.findByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: 'Freezer' }));

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #144. The screen copies the booking type and the "to"
    // location into the create call. The fake create call takes only a
    // Transfer to the location 100.
    expect(await within(list).findByText('4011')).toBeInTheDocument();
    // Source: issue #140, story 17. A Transfer row has no trash can.
    expect(
      within(list).queryByRole('button', { name: 'Spoiled' }),
    ).not.toBeInTheDocument();
  });

  test('a tap on the icon of a Consume row makes it a Transfer', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ amount: 1, bookingType: 'consume', code: '4011' }),
      ),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    const icon = await within(list).findByRole('button', {
      name: /Change to Transfer/u,
    });

    // Act
    await user.click(icon);

    // Assert
    // Source: issue #145. A tap on the row icon flips a Consume row to a
    // Transfer.
    await waitFor(() => {
      expect(rows[0]?.bookingType).toBe('transfer');
    });
    // Source: issue #140, story 17. The row on the screen is now a Transfer,
    // and a Transfer row has no trash can.
    await waitFor(() => {
      expect(
        within(list).queryByRole('button', { name: 'Spoiled' }),
      ).not.toBeInTheDocument();
    });
  });

  test('a tap on the icon of a Transfer row makes it a Consume', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ amount: 1, bookingType: 'transfer', code: '4011' }),
      ),
      updateHandler(rows),
    );
    renderPage();
    await user.click(screen.getByRole('radio', { name: 'Transfer' }));
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    const icon = await within(list).findByRole('button', {
      name: /Change to Consume/u,
    });

    // Act
    await user.click(icon);

    // Assert
    // Source: issue #145. A tap on the row icon flips a Transfer row to a
    // Consume.
    await waitFor(() => {
      expect(rows[0]?.bookingType).toBe('consume');
    });
    // Source: issue #140, story 17. The row on the screen is now a Consume,
    // and a Consume row has the trash can.
    expect(
      await within(list).findByRole('button', { name: 'Spoiled' }),
    ).toBeInTheDocument();
  });

  test('a tap on the trash can of a Consume row marks the row as spoiled', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ amount: 1, bookingType: 'consume', code: '4011' }),
      ),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    const trashCan = await within(list).findByRole('button', {
      name: 'Spoiled',
    });

    // Act
    await user.click(trashCan);

    // Assert
    // Source: issue #146. The trash can sets the spoiled flag of the row.
    await waitFor(() => {
      expect(rows[0]?.spoiled).toBe(true);
    });
    // Source: issue #146. The trash can shows that the flag is on.
    await waitFor(() => {
      expect(
        within(list).getByRole('button', { name: 'Spoiled' }),
      ).toHaveAttribute('aria-pressed', 'true');
    });
  });

  test('minus is off on a row with the amount 1', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ amount: 1, bookingType: 'consume', code: '4011' }),
      ),
    );
    renderPage();

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    // Source: issue #166, story 61. Minus stops before 0, so the amount 1
    // cannot go lower.
    expect(
      await within(scanSessionList()).findByRole('button', { name: 'Less' }),
    ).toBeDisabled();
  });

  test('a tap on minus lowers the amount 2 to 1', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({ amount: 2, bookingType: 'consume', code: '4011' }),
      ),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const minus = await within(scanSessionList()).findByRole('button', {
      name: 'Less',
    });

    // Act
    await user.click(minus);

    // Assert
    // Source: issue #140, story 16. Minus changes the amount by one tap.
    await waitFor(() => {
      expect(rows[0]?.amount).toBe(1);
    });
  });

  test('a typed unknown code gives the row the product name field', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          amount: 1,
          bookingType: 'consume',
          code: '9999',
          lookupResult: null,
          productId: null,
        }),
      ),
    );
    renderPage();

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    // Source: issue #140, story 21. An unknown code follows the path of the
    // Purchase scan screen, with the write-in name field.
    expect(
      await within(scanSessionList()).findByRole('textbox', {
        name: 'Product name',
      }),
    ).toBeInTheDocument();
  });
});
