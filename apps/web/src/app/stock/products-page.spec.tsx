import { render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';

import { apiServer } from '../../testing/api-server';
import { masterDataHandlers } from '../../testing/master-data-handlers';
import { aProductListItem } from '../../testing/next-api-rows';
import { setupStore } from '../store';
import { ProductsPage } from './products-page';

// The page in a new store, so that no test gets the API cache of a different
// test.
function renderPage() {
  render(
    <Provider store={setupStore()}>
      <ProductsPage />
    </Provider>,
  );
}

describe('ProductsPage', () => {
  test('the page shows each product that the API returns', async () => {
    // Arrange
    apiServer.use(
      ...masterDataHandlers({
        products: [
          aProductListItem({ id: 600, name: 'Bananas' }),
          aProductListItem({ id: 601, name: 'Oat milk' }),
        ],
      }),
    );

    // Act
    renderPage();

    // Assert
    const list = await screen.findByRole('list');
    // Source: issue #42 and spec #166 story 83. The page shows the product
    // list from the API.
    expect(within(list).getByText('Bananas')).toBeInTheDocument();
    // Source: issue #42 and spec #166 story 83. The page shows the product
    // list from the API.
    expect(within(list).getByText('Oat milk')).toBeInTheDocument();
    // Source: issue #42. The page shows every product, with no cut-off.
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });
});
