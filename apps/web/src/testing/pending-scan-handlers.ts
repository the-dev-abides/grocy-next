import { http, HttpResponse } from 'msw';

import type {
  Booking,
  CreateBooking,
  PendingScan,
  Problem,
  Product,
  UpdatePendingScan,
} from '../app/api/next-api';

const PENDING_SCANS_URL = '/api/v2/pending-scans';

// The fake pending scan list. It reads the rows of the test, so a change of
// the rows shows on the next read. The real list is most recent first.
export function listHandler(rows: readonly PendingScan[]) {
  return http.get(PENDING_SCANS_URL, () => HttpResponse.json({ items: rows }));
}

// The fake list of the household conversions. The household of a test has
// none.
export function noConversionsHandler() {
  return http.get('/api/v2/quantity-unit-conversions', () =>
    HttpResponse.json({ items: [] }),
  );
}

// The fake product read. It answers the products of the test, and "not
// found" for any other id.
export function productHandler(products: readonly Product[]) {
  return http.get<{ id: string }>('/api/v2/products/:id', ({ params }) => {
    const product = products.find(({ id }) => String(id) === params.id);
    return product === undefined
      ? new HttpResponse(null, { status: 404 })
      : HttpResponse.json(product);
  });
}

// The fake update call. It keeps each body in `bodies` and changes the row in
// the rows of the test. As the real server does, an update clears the error.
// An update that sets a product on a row that had none, or changes it, also
// clears the write-in name and the unit. The fake does not copy the default
// location of the product.
export function updateHandler(
  rows: readonly PendingScan[],
  bodies: UpdatePendingScan[] = [],
) {
  return http.patch<{ id: string }, UpdatePendingScan>(
    `${PENDING_SCANS_URL}/:id`,
    async ({ params, request }) => {
      const row = rows.find(({ id }) => String(id) === params.id);
      if (row === undefined) {
        return new HttpResponse(null, { status: 404 });
      }
      const body = await request.json();
      bodies.push(body);
      const previousProductId = row.productId;
      Object.assign(row, body, { error: null });
      if (row.productId !== null && row.productId !== previousProductId) {
        row.quantityUnitId = null;
        row.writeInName = null;
      }
      return HttpResponse.json(row);
    },
  );
}

// The fake delete call. It removes the row from the rows of the test.
export function deleteHandler(rows: PendingScan[]) {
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

// The fake accept of a Purchase that Grocy books. It removes the row from the
// rows of the test and answers the booking with one stock log row. The stock
// log rows use the id range 1100 to 1199.
export function acceptHandler(rows: PendingScan[]) {
  return http.post<never, CreateBooking>(
    '/api/v2/bookings',
    async ({ request }) => {
      const { pendingScanId } = await request.json();
      const row = rows.find(({ id }) => id === pendingScanId);
      if (row?.productId == null) {
        return new HttpResponse(null, { status: 404 });
      }
      rows.splice(rows.indexOf(row), 1);
      const booking: Booking = {
        bookings: [
          {
            amount: 1,
            dueDate: null,
            id: 1100,
            locationId: null,
            note: null,
            price: null,
            purchasedDate: '2026-01-15',
            spoiled: false,
            stockEntryId: null,
            storeId: null,
            transactionType: 'purchase',
          },
        ],
        bookingType: row.bookingType,
        pendingScanId,
        productId: row.productId,
        transactionId: 'x1',
      };
      return HttpResponse.json(booking);
    },
  );
}

// The fake accept that Grocy refuses. As ADR 0010 and issue #99 state, the
// row stays and gets the Grocy message as its error, and the answer is the
// grocy-refused problem.
export function refusedAcceptHandler(rows: PendingScan[], message: string) {
  return http.post<never, CreateBooking>(
    '/api/v2/bookings',
    async ({ request }) => {
      const { pendingScanId } = await request.json();
      const row = rows.find(({ id }) => id === pendingScanId);
      if (row === undefined) {
        return new HttpResponse(null, { status: 404 });
      }
      row.error = message;
      const problem: Problem = {
        detail: message,
        grocy: { message, status: 400 },
        instance: '/api/v2/bookings',
        status: 422,
        title: 'Grocy refused the change',
        type: '/problems/grocy-refused',
      };
      return HttpResponse.json(problem, { status: 422 });
    },
  );
}
