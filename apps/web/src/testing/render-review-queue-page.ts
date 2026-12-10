import type { ProviderProps } from 'react-redux';

import { render } from '@testing-library/react';
import { createElement } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import { ReviewQueuePage } from '../app/review-queue/review-queue-page';
import { setupStore } from '../app/store';

// The review queue page in a new store and a memory router. The file has no
// JSX, because the spec type check includes only the `.ts` files of this
// directory. The props of the store provider hold the children, because its
// type has a required `children` field.
export function renderReviewQueuePage() {
  const page = createElement(ReviewQueuePage);
  const router = createElement(
    MemoryRouter,
    { initialEntries: ['/review-queue'] },
    page,
  );
  const storeProvider: ProviderProps = {
    children: router,
    store: setupStore(),
  };
  render(createElement(Provider, storeProvider));
}
