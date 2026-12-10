import { act, render, screen, waitFor, within } from '@testing-library/react';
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
import { aPendingScan, aProductListItem } from '../../testing/next-api-rows';
import { setupStore } from '../store';
import { PurchaseScanPage } from './purchase-scan-page';

const PENDING_SCANS_URL = '/api/v2/pending-scans';

const FIRST_PENDING_SCAN_ID = 700;

const MERGE_TIME = '2026-01-15T10:05:00.000Z';

// The fake pending scan list. It reads the rows of the test.
function listHandler(rows: readonly PendingScan[]) {
  return http.get(PENDING_SCANS_URL, () => HttpResponse.json({ items: rows }));
}

// The fake create call of a Purchase, with the rules of issues #93 and #94.
// A code in `products` resolves to that product id. Any other code has no
// product. The row takes the fields of the body, and the amount is one. A
// repeat scan of an open code adds one to that row and answers 200.
function createHandler(
  rows: PendingScan[],
  products: Readonly<Record<string, number>> = {},
) {
  return http.post<never, CreatePendingScan>(
    PENDING_SCANS_URL,
    async ({ request }) => {
      const body = await request.json();
      if (body.bookingType !== 'purchase') {
        return new HttpResponse(null, { status: 400 });
      }
      const open = rows.find(({ code }) => code === (body.code ?? null));
      if (open !== undefined) {
        open.amount = (open.amount ?? 0) + 1;
        open.scannedAt = MERGE_TIME;
        return HttpResponse.json(open, { status: 200 });
      }
      const { bookingType, ...fields } = body;
      const row = aPendingScan({
        ...fields,
        amount: 1,
        bookingType,
        id: FIRST_PENDING_SCAN_ID + rows.length,
        productId: products[body.code ?? ''] ?? null,
      });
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
      <MemoryRouter initialEntries={['/scan/purchase']}>
        <Routes>
          <Route path="/scan/purchase" element={<PurchaseScanPage />} />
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

describe('PurchaseScanPage', () => {
  test('a typed code of a known product shows one row with the product name', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
    );
    renderPage();

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #93. The row of a known code shows the product name.
    expect(await within(list).findByText('Bananas')).toBeInTheDocument();
    // Source: issue #93. A typed code makes one row.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  test('a typed unknown code shows the code, and the lookup name after the next refresh', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    const list = scanSessionList();

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    // Source: issue #93. A typed unknown code shows the bare code on a row.
    expect(await within(list).findByText('9999')).toBeInTheDocument();

    // Arrange
    // The lookup worker of the API stores its result on the row.
    const [row] = rows;
    if (row === undefined) {
      throw new Error('The create call made no row.');
    }
    row.lookupResult = {
      brand: null,
      imageUrl: null,
      name: 'Oat milk',
      netQuantity: null,
      netQuantityUnit: null,
      quantityText: null,
      service: 'Open Food Facts',
      sourceUrl: 'https://world.openfoodfacts.org/product/9999',
    };

    // Assert
    // Source: issue #88 and ADR 0010. The list refreshes every three seconds,
    // and the row then shows the name of the lookup result.
    expect(
      await within(list).findByText('Oat milk', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  test('a repeat scan adds one to the existing row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    await within(list).findByText('1');

    // Act
    await user.type(codeField(), '4011{Enter}');

    // Assert
    // Source: issue #94. A code typed two times shows the amount two.
    expect(await within(list).findByText('2')).toBeInTheDocument();
    // Source: issue #94. A code typed two times shows one row.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  test('plus adds one to the amount of a row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    await within(list).findByText('1');

    // Act
    await user.click(within(list).getByRole('button', { name: 'More' }));

    // Assert
    // Source: issue #94. Plus on a row changes the amount.
    expect(await within(list).findByText('2')).toBeInTheDocument();
  });

  test('minus takes one from the amount of a row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
      updateHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '4011{Enter}');
    await user.type(codeField(), '4011{Enter}');
    const list = scanSessionList();
    await within(list).findByText('2');

    // Act
    await user.click(within(list).getByRole('button', { name: 'Less' }));

    // Assert
    // Source: issue #94. Minus on a row changes the amount.
    expect(await within(list).findByText('1')).toBeInTheDocument();
  });

  test('the reject of a row removes it from the scan session list', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
      deleteHandler(rows),
    );
    renderPage();
    await user.type(codeField(), '9999{Enter}');
    const list = scanSessionList();
    await within(list).findByText('9999');

    // Act
    await user.click(within(list).getByRole('button', { name: 'Reject' }));

    // Assert
    // Source: issue #88, story 18. A rejected scan is gone from the list.
    await waitFor(() => {
      expect(within(list).queryByText('9999')).not.toBeInTheDocument();
    });
  });

  test('a location set in the defaults lands on the next row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({ locations: [{ id: 100, name: 'Pantry' }] }),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    await user.click(screen.getByRole('button', { name: /Defaults/u }));
    await user.click(screen.getByRole('combobox', { name: 'Location' }));
    await user.click(await screen.findByRole('option', { name: 'Pantry' }));

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    // Source: issue #96. A location set in the section lands on the row of
    // the next typed code.
    expect(
      await within(scanSessionList()).findByText(/\bPantry\b/u),
    ).toBeInTheDocument();
  });

  test('a store set in the defaults lands on the next row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({ stores: [{ id: 200, name: 'Corner shop' }] }),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    await user.click(screen.getByRole('button', { name: /Defaults/u }));
    await user.click(screen.getByRole('combobox', { name: 'Store' }));
    await user.click(
      await screen.findByRole('option', { name: 'Corner shop' }),
    );

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    await within(scanSessionList()).findByText('9999');
    // Source: issue #96. A store set in the section lands on the row of the
    // next typed code. The row on the scan screen does not show the store,
    // so the check reads the row that the API stored.
    expect(rows[0]?.storeId).toBe(200);
  });

  test('a fixed due date set in the defaults lands on the next row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    await user.click(screen.getByRole('button', { name: /Defaults/u }));
    await user.click(screen.getByRole('combobox', { name: 'Due date' }));
    await user.click(await screen.findByRole('option', { name: 'Fixed date' }));
    await user.type(screen.getByLabelText('Date'), '2026-02-01');

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    // Source: issue #96 and ADR 0010. The due date rule of the defaults lands
    // on the row of the next typed code.
    expect(
      await within(scanSessionList()).findByText(/\b2026-02-01\b/u),
    ).toBeInTheDocument();
  });

  test('a price for the next scan lands on the next row, and the field clears', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    const priceField = screen.getByRole('textbox', {
      name: 'Price for the next scan',
    });
    await user.type(priceField, '2.5');

    // Act
    await user.type(codeField(), '9999{Enter}');

    // Assert
    // Source: issue #96. A price typed before a scan lands on that row with
    // its price type.
    expect(
      await within(scanSessionList()).findByText(/\b2\.5 unit\b/u),
    ).toBeInTheDocument();
    // Source: issue #96. The field clears after the scan.
    expect(priceField).toHaveValue('');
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

  test('a create call that fails with 500 shows an alert', async () => {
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
    // Source: issue #166, story 56. A code that does not become a pending
    // scan shows an alert.
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

// A hardware scanner sends key presses. The tests send key presses and fake
// nothing, as ADR 0015 section 8 decided.
describe('PurchaseScanPage with a hardware scanner', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('a code and Enter with no field in focus shows one row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
    );
    renderPage();

    // Act
    await user.keyboard('4011{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #141. A code and Enter with no field in focus makes a row.
    expect(await within(list).findByText('Bananas')).toBeInTheDocument();
    // Source: issue #141. Each scanner code makes one create call.
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  test('a focused field keeps its key presses', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(...masterDataHandlers(), listHandler(rows));
    renderPage();
    const priceField = screen.getByRole('textbox', {
      name: 'Price for the next scan',
    });

    // Act
    await user.type(priceField, '4011{Enter}');

    // Assert
    // Source: issue #141. A scan into a focused field goes into that field.
    expect(priceField).toHaveValue('4011');
  });

  test('the key presses before a gap of more than one second are discarded', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(
      Temporal.Instant.from('2026-01-15T10:00:00.000Z').epochMilliseconds,
    );
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    await user.keyboard('40');
    vi.setSystemTime(
      Temporal.Instant.from('2026-01-15T10:00:01.001Z').epochMilliseconds,
    );

    // Act
    await user.keyboard('11{Enter}');

    // Assert
    const list = scanSessionList();
    // Source: issue #141. The listener discards the collected text after one
    // second with no key, so the code is only the keys after the gap.
    expect(await within(list).findByText('11')).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  test('the Enter of a scan does not press the focused button', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Bananas' })],
      }),
      listHandler(rows),
      createHandler(rows, { '4011': 600 }),
    );
    renderPage();
    act(() => {
      screen.getByRole('button', { name: 'Done' }).focus();
    });

    // Act
    await user.keyboard('4011{Enter}');

    // Assert
    // Source: issue #141. The code makes a row.
    expect(
      await within(scanSessionList()).findByText('Bananas'),
    ).toBeInTheDocument();
    // Source: issue #141. The listener stops the Enter, so the Enter presses
    // no button. Done did not open the review queue.
    expect(screen.queryByText('The review queue')).not.toBeInTheDocument();
  });

  // Bug: https://github.com/the-dev-abides/grocy-next/issues/182
  test.fails('a focused custom select keeps its key presses', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows: PendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers(),
      listHandler(rows),
      createHandler(rows),
    );
    renderPage();
    await user.click(screen.getByRole('button', { name: /Defaults/u }));
    act(() => {
      screen.getByRole('combobox', { name: 'Location' }).focus();
    });

    // Act
    await user.keyboard('4011{Enter}');

    // Assert
    // A typed code after the keys makes a row. Thus the list below holds
    // each row that the keys made.
    await user.keyboard('{Escape}');
    await user.type(codeField(), '5000{Enter}');
    const list = scanSessionList();
    await within(list).findByText('5000');
    // Source: issue #141. A key on a select goes into that select, not to the
    // listener.
    expect(within(list).queryByText('4011')).not.toBeInTheDocument();
  });
});
