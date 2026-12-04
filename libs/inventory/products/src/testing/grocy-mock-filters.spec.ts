import { describe, expect, it } from 'vitest';

import { locationRow, stockEntryRow } from './grocy/grocy-rows.ts';
import { answerRows, answerStockEntries } from './test-app.ts';

// The tests of the library trust the Grocy mock to filter the rows as Grocy
// does. A fault in a filter can make a test pass for the wrong reason. Thus
// these tests prove the two filters of the mock. The mock is test code, so
// the tests call the two helpers directly.

const ROWS_URL = 'http://grocy.test/api/objects/locations';
const ENTRIES_URL = 'http://grocy.test/api/stock/products/201/entries';

describe('the row filter of the Grocy mock', () => {
  it('answers every row when the request has no condition', async () => {
    // Arrange
    const pantry = locationRow({ active: 1, id: 1, name: 'Pantry' });
    const garage = locationRow({ active: 0, id: 2, name: 'Garage' });
    const answer = answerRows([pantry, garage]);

    // Act
    const response = answer({ request: new Request(ROWS_URL) });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // applies no filter when the request has no query[] value:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/BaseApiController.php#L49-L54
    expect(await response.json()).toStrictEqual([pantry, garage]);
  });

  it('answers only the rows that match the condition', async () => {
    // Arrange
    const pantry = locationRow({ active: 1, id: 1, name: 'Pantry' });
    const garage = locationRow({ active: 0, id: 2, name: 'Garage' });
    const answer = answerRows([pantry, garage]);

    // Act
    const response = answer({
      request: new Request(`${ROWS_URL}?query[]=active=1`),
    });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // adds one SQL condition for each query[] value:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/BaseApiController.php#L88-L144
    expect(await response.json()).toStrictEqual([pantry]);
  });

  it('answers only the rows that match every condition', async () => {
    // Arrange
    const pantry = locationRow({ active: 1, id: 1, name: 'Pantry' });
    const freezer = locationRow({
      active: 1,
      id: 2,
      is_freezer: 1,
      name: 'Freezer',
    });
    const garage = locationRow({
      active: 0,
      id: 3,
      is_freezer: 1,
      name: 'Garage',
    });
    const answer = answerRows([pantry, freezer, garage]);

    // Act
    const response = answer({
      request: new Request(`${ROWS_URL}?query[]=active=1&query[]=is_freezer=1`),
    });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // adds one SQL condition for each query[] value, and the conditions
    // join with AND. A row must thus match every condition:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/BaseApiController.php#L88-L144
    expect(await response.json()).toStrictEqual([freezer]);
  });

  it('answers no row when no row has the field of the condition', async () => {
    // Arrange
    const pantry = locationRow({ active: 1, id: 1, name: 'Pantry' });
    const answer = answerRows([pantry]);

    // Act
    const response = answer({
      request: new Request(`${ROWS_URL}?query[]=product_id=1`),
    });

    // Assert
    // The mock differs from Grocy here. Grocy 4.7.1 puts the field into the
    // SQL without a check. SQLite then stops the query with "no such
    // column", and Grocy answers HTTP 500 with an `error_message`:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/BaseApiController.php#L88-L144
    // The mock answers an empty list. This test records what the mock does.
    // It does not record what Grocy does.
    expect(await response.json()).toStrictEqual([]);
  });
});

describe('the stock entries filter of the Grocy mock', () => {
  it('answers the entries of the sub-products for include_sub_products=true', async () => {
    // Arrange
    const own = stockEntryRow({ id: 501, product_id: 201, stock_id: 'a1' });
    const sub = stockEntryRow({ id: 502, product_id: 202, stock_id: 'b2' });
    const answer = answerStockEntries(201, [own, sub]);

    // Act
    const response = answer({
      request: new Request(`${ENTRIES_URL}?include_sub_products=true`),
    });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // adds the entries of the sub-products only for a true
    // include_sub_products value:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/StockApiController.php#L643-L652
    expect(await response.json()).toStrictEqual([own, sub]);
  });

  it('answers only the entries of the product with no include_sub_products', async () => {
    // Arrange
    const own = stockEntryRow({ id: 501, product_id: 201, stock_id: 'a1' });
    const sub = stockEntryRow({ id: 502, product_id: 202, stock_id: 'b2' });
    const answer = answerStockEntries(201, [own, sub]);

    // Act
    const response = answer({ request: new Request(ENTRIES_URL) });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // adds the entries of the sub-products only for a true
    // include_sub_products value:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/StockApiController.php#L643-L652
    expect(await response.json()).toStrictEqual([own]);
  });

  it('answers only the entries of the product for include_sub_products=false', async () => {
    // Arrange
    const own = stockEntryRow({ id: 501, product_id: 201, stock_id: 'a1' });
    const sub = stockEntryRow({ id: 502, product_id: 202, stock_id: 'b2' });
    const answer = answerStockEntries(201, [own, sub]);

    // Act
    const response = answer({
      request: new Request(`${ENTRIES_URL}?include_sub_products=false`),
    });

    // Assert
    // Source: implied requirement 1, and the Grocy source code. Grocy 4.7.1
    // adds the entries of the sub-products only for a true
    // include_sub_products value:
    // https://github.com/grocy/grocy/blob/v4.7.1/controllers/Api/StockApiController.php#L643-L652
    expect(await response.json()).toStrictEqual([own]);
  });
});
