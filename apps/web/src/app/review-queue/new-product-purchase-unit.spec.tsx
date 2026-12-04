import type {
  LocationList,
  PendingScanList,
  ProductGroupList,
  ProductList,
  QuantityUnitConversionList,
  QuantityUnitList,
  StoreList,
} from '../api/next-api';

import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { nextApi, setUpNextApiMock } from '../../testing/next-api-mock';
import { setupStore } from '../store';
import { ReviewQueuePage } from './review-queue-page';

setUpNextApiMock();

// A render of the review queue page with a new store. Thus the API cache of
// one test never reaches the next test. The page uses no router and no shell,
// so the test starts neither.
function renderReviewQueuePage(): void {
  render(
    <Provider store={setupStore()}>
      <ReviewQueuePage />
    </Provider>,
  );
}

describe('the purchase unit proposal of the new product form', () => {
  it('proposes the household unit of the package that the label names', async () => {
    // Arrange
    // ADR 0011 gives the two lists of the proposal. The household unit "ml"
    // is in the name list of the stock unit, and the lookup has a net
    // quantity in ml. Thus the form proposes units. The label "750 ml
    // bottle" names the package "bottle", and the household has the unit
    // "Bottle". The approved direct test of the rule has the same case. The
    // household also has the unit "Pack", which the rule proposes when the
    // label names no package.
    const quantityUnits: QuantityUnitList = {
      items: [
        { id: 302, name: 'Pack' },
        { id: 305, name: 'ml' },
        { id: 307, name: 'Bottle' },
      ],
    };
    const pendingScans: PendingScanList = {
      items: [
        {
          amount: 1,
          bookingType: 'purchase',
          code: '4006381333931',
          createdAt: '2026-12-01T09:00:00.000Z',
          dueDate: null,
          error: null,
          id: 1,
          lastLookupAt: '2026-12-01T09:00:00.000Z',
          locationId: null,
          lookupResult: {
            brand: null,
            imageUrl: null,
            name: 'Still mineral water',
            netQuantity: 750,
            netQuantityUnit: 'ml',
            packageShapes: [],
            quantityText: '750 ml bottle',
            service: 'Open Food Facts',
            sourceUrl: 'https://world.openfoodfacts.org/product/4006381333931',
          },
          note: null,
          price: null,
          priceType: 'unit',
          productBarcodeId: null,
          productGroupId: null,
          productId: null,
          quantityUnitId: null,
          scannedAt: '2026-12-01T09:00:00.000Z',
          spoiled: false,
          stockEntryId: null,
          storeId: null,
          toLocationId: null,
          updatedAt: '2026-12-01T09:00:00.000Z',
          writeInName: null,
        },
      ],
    };
    // The page shows the rows only when each master data list has loaded.
    // No check needs a row of these lists, so each list is empty.
    const locations: LocationList = { items: [] };
    const productGroups: ProductGroupList = { items: [] };
    const products: ProductList = { items: [] };
    const conversions: QuantityUnitConversionList = { items: [] };
    const stores: StoreList = { items: [] };
    nextApi.use(
      http.get('/api/v2/pending-scans', () => HttpResponse.json(pendingScans)),
      http.get('/api/v2/quantity-units', () =>
        HttpResponse.json(quantityUnits),
      ),
      http.get('/api/v2/locations', () => HttpResponse.json(locations)),
      http.get('/api/v2/product-groups', () =>
        HttpResponse.json(productGroups),
      ),
      http.get('/api/v2/products', () => HttpResponse.json(products)),
      http.get('/api/v2/quantity-unit-conversions', () =>
        HttpResponse.json(conversions),
      ),
      http.get('/api/v2/stores', () => HttpResponse.json(stores)),
    );
    const user = userEvent.setup();
    renderReviewQueuePage();

    // Act
    await user.click(
      await screen.findByRole('button', { name: 'New product' }),
    );

    // Assert
    const form = await screen.findByRole('dialog', { name: 'New product' });
    expect(
      within(form).getByRole('combobox', { name: 'Purchase unit' }),
    ).toHaveTextContent('Bottle');
  });
});
