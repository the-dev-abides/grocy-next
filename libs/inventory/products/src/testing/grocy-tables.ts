import { activeRowsOf } from '@grocy-next/shared-grocy-test-data';
import { http, HttpResponse } from 'msw';

// The objects endpoint of the fake Grocy of the tests.
const OBJECTS_URL = 'http://grocy.test/api/objects';

// The fake Grocy objects endpoint of one table. It applies the `active=1`
// filter of the request, as Grocy does.
export function tableHandler(
  table: string,
  rows: readonly { active: number }[],
) {
  return http.get(`${OBJECTS_URL}/${table}`, ({ request }) =>
    HttpResponse.json(activeRowsOf(rows, request.url)),
  );
}

// The fake Grocy objects endpoint of one table, when Grocy answers 500.
export function failingTableHandler(table: string) {
  return http.get(
    `${OBJECTS_URL}/${table}`,
    () => new HttpResponse(null, { status: 500 }),
  );
}
