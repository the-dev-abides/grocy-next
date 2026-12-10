import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import type {
  CreateProduct,
  LookupResult,
  UpdatePendingScan,
} from '../api/next-api';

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
  refusedAcceptHandler,
  updateHandler,
} from '../../testing/pending-scan-handlers';
import { shownNames, tableRow } from '../../testing/review-queue-screen';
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

// The lookup result of UPC 196633911698 from issue #131: a bag of 4450 g.
function rolledOatsLookup(): LookupResult {
  return {
    brand: 'Kirkland Signature',
    imageUrl: null,
    name: 'Rolled oats',
    netQuantity: 4450,
    netQuantityUnit: 'g',
    packageShapes: ['en:bag'],
    quantityText: '4.45kg',
    service: 'Open Food Facts',
    sourceUrl: 'https://world.openfoodfacts.org/product/196633911698',
  };
}

describe('ReviewQueuePage', () => {
  test('a picked product is on the row that had no product', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        code: '4011',
        id: 701,
        writeInName: 'Oat milk',
      }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Oat drink' })],
      }),
      noConversionsHandler(),
      listHandler(rows),
      updateHandler(rows, bodies),
      productHandler([aProduct({ id: 600, name: 'Oat drink' })]),
    );
    renderPage();
    const row = await tableRow('Oat milk');
    await user.click(within(row).getByRole('button', { name: 'Pick product' }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Search the products' }),
      'oat',
    );

    // Act
    await user.click(
      within(screen.getByRole('list', { name: 'Products' })).getByRole(
        'button',
        { name: 'Oat drink' },
      ),
    );

    // Assert
    // Source: issue #100. The pick sets the product on the row.
    await waitFor(() => {
      expect(bodies).toEqual([{ productId: 600 }]);
    });
    // Source: issue #166, story 70. The row then has the product.
    await waitFor(async () => {
      expect(await shownNames()).toEqual(['Oat drink']);
    });
  });

  test('the short product form opens with the proposals of the lookup result', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        code: '196633911698',
        id: 701,
        locationId: 101,
        lookupResult: rolledOatsLookup(),
      }),
    ];
    apiServer.use(
      ...masterDataHandlers({
        locations: [{ id: 101, name: 'Pantry' }],
        quantityUnits: [
          { id: 401, name: 'gram' },
          { id: 402, name: 'kilogram' },
          { id: 403, name: 'bag' },
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
    );
    renderPage();
    const row = await tableRow('Rolled oats');

    // Act
    await user.click(within(row).getByRole('button', { name: 'New product' }));

    // Assert
    const form = await screen.findByRole('dialog', { name: 'New product' });
    // Source: issue #101 and ADR 0011. The name comes from the lookup.
    expect(within(form).getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Rolled oats',
    );
    // Source: issue #101. The description has the brand and the quantity
    // text.
    expect(
      within(form).getByRole('textbox', { name: 'Description' }),
    ).toHaveValue('Kirkland Signature, 4.45kg');
    // Source: issue #131. The household unit whose name matches g is the
    // stock unit.
    expect(
      within(form).getByRole('combobox', { name: 'Stock unit' }),
    ).toHaveTextContent('gram');
    // Source: issue #131. A bag shape gives the bag unit as the purchase
    // unit.
    expect(
      within(form).getByRole('combobox', { name: 'Purchase unit' }),
    ).toHaveTextContent('bag');
    // Source: issues #101 and #131. The household cannot convert a bag to a
    // gram, so the form proposes the factor from the net quantity: one bag
    // holds 4450 g.
    expect(
      within(form).getByRole('spinbutton', {
        name: 'One bag is how many gram',
      }),
    ).toHaveValue(4450);
  });

  test('the short product form creates the product, and the row then has it', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({
        amount: 1,
        bookingType: 'purchase',
        code: '196633911698',
        id: 701,
        locationId: 101,
        lookupResult: rolledOatsLookup(),
      }),
    ];
    const creates: CreateProduct[] = [];
    const updates: UpdatePendingScan[] = [];
    const created = aProduct({
      id: 601,
      name: 'Rolled oats',
      purchaseUnitId: 403,
      stockUnitId: 401,
    });
    apiServer.use(
      ...masterDataHandlers({
        locations: [{ id: 101, name: 'Pantry' }],
        quantityUnits: [
          { id: 401, name: 'gram' },
          { id: 403, name: 'bag' },
        ],
      }),
      noConversionsHandler(),
      listHandler(rows),
      http.post<never, CreateProduct>(
        '/api/v2/products',
        async ({ request }) => {
          creates.push(await request.json());
          return HttpResponse.json(created, { status: 201 });
        },
      ),
      updateHandler(rows, updates),
      productHandler([created]),
    );
    renderPage();
    const row = await tableRow('Rolled oats');
    await user.click(within(row).getByRole('button', { name: 'New product' }));
    const form = await screen.findByRole('dialog', { name: 'New product' });

    // Act
    await user.click(
      within(form).getByRole('button', { name: 'Create and use' }),
    );

    // Assert
    // Source: issues #101 and #131. The create sends the proposals and the
    // location of the row.
    await waitFor(() => {
      expect(creates).toHaveLength(1);
    });
    expect(creates[0]).toMatchObject({
      description: 'Kirkland Signature, 4.45kg',
      locationId: 101,
      name: 'Rolled oats',
      purchaseToStockFactor: 4450,
      purchaseUnitId: 403,
      stockUnitId: 401,
    });
    // Source: issue #101 and ADR 0010. The update then sets the new product
    // on the row.
    await waitFor(() => {
      expect(updates).toEqual([{ productId: 601 }]);
    });
    // Source: issue #166, story 71. The row then has the product, so it is
    // ready for the accept.
    expect(
      await within(await tableRow('Rolled oats')).findByRole('button', {
        name: 'Accept',
      }),
    ).toBeInTheDocument();
  });

  test('Accept on a ready row books it, and the row leaves the queue', async () => {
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
    const row = await tableRow('Apples');

    // Act
    await user.click(within(row).getByRole('button', { name: 'Accept' }));

    // Assert
    // Source: issue #166, story 72, and issue #99. An accepted row leaves the
    // queue.
    await waitFor(async () => {
      expect(await shownNames()).toEqual([]);
    });
  });

  test('a count on an Inventory row makes the row ready', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({ bookingType: 'inventory', id: 701, productId: 600 }),
    ];
    const bodies: UpdatePendingScan[] = [];
    apiServer.use(
      ...masterDataHandlers({
        products: [aProductListItem({ id: 600, name: 'Apples' })],
        quantityUnits: [{ id: 401, name: 'pack' }],
      }),
      noConversionsHandler(),
      listHandler(rows),
      productHandler([
        aProduct({ id: 600, name: 'Apples', stockAmount: 5, stockUnitId: 401 }),
      ]),
      updateHandler(rows, bodies),
    );
    renderPage();
    const row = await tableRow('Apples');
    const countField = await within(row).findByRole('spinbutton', {
      name: 'Count in pack',
    });

    // Act
    await user.type(countField, '3{Enter}');

    // Assert
    // Source: issue #102. The count is the amount of the Inventory row.
    await waitFor(() => {
      expect(bodies).toEqual([{ amount: 3 }]);
    });
    // Source: issue #166, story 73, and issue #102. A row with a count is
    // ready for the accept.
    expect(
      await within(await tableRow('Apples')).findByRole('button', {
        name: 'Accept',
      }),
    ).toBeInTheDocument();
  });

  test('a failed accept keeps the row with the Grocy message', async () => {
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
      refusedAcceptHandler(rows, 'The location does not exist'),
    );
    renderPage();
    const row = await tableRow('Apples');

    // Act
    await user.click(within(row).getByRole('button', { name: 'Accept' }));

    // Assert
    // Source: issue #166, story 81, and issue #99. The row stays and shows
    // the Grocy message.
    expect(
      await within(row).findByText('The location does not exist'),
    ).toBeInTheDocument();
    // Source: issue #99. A failed row offers Accept again.
    expect(
      within(row).getByRole('button', { name: 'Accept again' }),
    ).toBeInTheDocument();
  });

  test('Reject removes the row', async () => {
    // Arrange
    const user = userEvent.setup();
    const rows = [
      aPendingScan({ bookingType: 'purchase', id: 702, writeInName: 'Milk' }),
      aPendingScan({ bookingType: 'purchase', id: 701, writeInName: 'Apples' }),
    ];
    apiServer.use(
      ...masterDataHandlers(),
      noConversionsHandler(),
      listHandler(rows),
      deleteHandler(rows),
    );
    renderPage();
    const row = await tableRow('Apples');

    // Act
    await user.click(within(row).getByRole('button', { name: 'Reject' }));

    // Assert
    // Source: issues #99 and #176. A reject removes the row.
    await waitFor(async () => {
      expect(await shownNames()).toEqual(['Milk']);
    });
  });
});
