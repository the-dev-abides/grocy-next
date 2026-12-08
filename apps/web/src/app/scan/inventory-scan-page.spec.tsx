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
import {
  aPendingScan,
  aProduct,
  aProductListItem,
} from '../../testing/next-api-rows';
import { setupStore } from '../store';
import { InventoryScanPage } from './inventory-scan-page';

const PENDING_SCANS_URL = '/api/v2/pending-scans';

// The fake pending scan list. It reads the rows of the test.
function listHandler(rows: readonly PendingScan[]) {
  return http.get(PENDING_SCANS_URL, () => HttpResponse.json({ items: rows }));
}

// The fake create call for the one code of `row`, with the Inventory rule of
// issue #98: a repeat scan returns the open row with 200 and changes nothing.
// The fake refuses a call that does not carry the code and the booking type of
// `row`.
function createHandler(rows: PendingScan[], row: PendingScan) {
  return http.post<never, CreatePendingScan>(
    PENDING_SCANS_URL,
    async ({ request }) => {
      const body = await request.json();
      if (
        (body.code ?? null) !== row.code ||
        body.bookingType !== row.bookingType
      ) {
        return new HttpResponse(null, { status: 400 });
      }
      if (rows.includes(row)) {
        return HttpResponse.json(row, { status: 200 });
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

// The fake delete call. It removes the row from the rows of the test.
function deleteHandler(rows: PendingScan[]) {
  return http.delete<{ id: string }>(
    `${PENDING_SCANS_URL}/:id`,
    ({ params }) => {
      const row = rows.find(({ id }) => String(id) === params.id);
      if (row === undefined) {
        return new HttpResponse(null, { status: 404 });
      }
      rows.splice(rows.indexOf(row), 1);
      return HttpResponse.json(row);
    },
  );
}

// The page in a new store and a memory router. The stand-in takes the place of
// the review queue page, because that page is a different boundary.
function renderPage() {
  render(
    <Provider store={setupStore()}>
      <MemoryRouter initialEntries={['/scan/inventory']}>
        <Routes>
          <Route path="/scan/inventory" element={<InventoryScanPage />} />
          <Route path="/review-queue" element={<p>The review queue</p>} />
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

describe('InventoryScanPage', () => {
  test('a typed code of a known product shows one row with the name and the stock', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
        quantityUnits: [{ id: 400, name: 'pack' }],
      }),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          bookingType: 'inventory',
          code: '4011',
          productId: 600,
        }),
      ),
      http.get('/api/v2/products/600', () => {
        return HttpResponse.json(
          aProduct({ id: 600, stockAmount: 5, stockUnitId: 400 }),
        );
      }),
    );
    renderPage();

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #98. The row shows the product name.
    expect(await within(list).findByText('Bananas')).toBeInTheDocument();
    // Source: issue #98. A typed code shows one row.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    // Source: issues #98 and #162. The row shows the Grocy stock as the amount
    // and the unit name.
    expect(await within(list).findByText(/\b5 pack\b/)).toBeInTheDocument();
  });

  test('the same code typed again leaves one row with no change', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
        quantityUnits: [{ id: 400, name: 'pack' }],
      }),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          bookingType: 'inventory',
          code: '4011',
          productId: 600,
        }),
      ),
      http.get('/api/v2/products/600', () => {
        return HttpResponse.json(
          aProduct({ id: 600, stockAmount: 5, stockUnitId: 400 }),
        );
      }),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    await within(list).findByText(/\b5 pack\b/);

    // Act
    await user.type(codeField(), '4011{Enter}');
    // The screen shows these words after the list loads again, so the rows
    // below are the rows after the second code.
    // Source: docs/user/scan-screens.md. The banner of a repeat scan.
    await screen.findByText('Already in the list');

    // Assert
    // Source: issue #98. The same code typed again leaves one row.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    // Source: issue #98. A repeat scan changes nothing on the row.
    expect(within(list).getByText('Bananas')).toBeInTheDocument();
    expect(within(list).getByText(/\b5 pack\b/)).toBeInTheDocument();
  });

  test('a typed unknown code shows the write-in name field', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          bookingType: 'inventory',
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
    // Source: issue #98. A row for an unknown code shows the write-in name
    // field.
    expect(
      await within(scanSessionList()).findByRole('textbox', {
        name: 'Product name',
      }),
    ).toBeInTheDocument();
  });

  test('a typed write-in name is on the row after the update', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          bookingType: 'inventory',
          code: '9999',
          lookupResult: null,
          productId: null,
        }),
      ),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '9999{Enter}');
    const list = scanSessionList();
    const nameField = await within(list).findByRole('textbox', {
      name: 'Product name',
    });

    // Act
    await user.type(nameField, 'Oat milk{Enter}');

    // Assert
    // Source: issue #98. The typed name is on the row. The field shows its
    // value in no text node, so this check finds the name of the row.
    expect(await within(list).findByText('Oat milk')).toBeInTheDocument();
  });

  test('Done opens the review queue', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(...masterDataHandlers(), listHandler(rows));
    renderPage();

    // Act
    await user.click(screen.getByRole('button', { name: 'Done' }));

    // Assert
    // Source: issue #88, stories 26 and 35. Done opens the review queue.
    expect(await screen.findByText('The review queue')).toBeInTheDocument();
  });

  test('the reject of a row removes it from the scan session list', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(
        rows,
        aPendingScan({
          bookingType: 'inventory',
          code: '9999',
          lookupResult: null,
          productId: null,
        }),
      ),
      deleteHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '9999{Enter}');
    const list = scanSessionList();
    await within(list).findByText('9999');
    const rejectButton = within(list).getByRole('button', { name: 'Reject' });

    // Act
    await user.click(rejectButton);

    // Assert
    // Source: issue #88, story 18. A rejected scan is gone from the list.
    await waitFor(() => {
      expect(within(list).queryByText('9999')).not.toBeInTheDocument();
    });
  });

  test('a create call that fails with 500 shows the alert', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      http.post(
        PENDING_SCANS_URL,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    renderPage();

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    // Source: issue #162. The maintainer approved this text.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^The code did not become a pending scan\. Check that the API runs\.$/u,
    );
  });
});
