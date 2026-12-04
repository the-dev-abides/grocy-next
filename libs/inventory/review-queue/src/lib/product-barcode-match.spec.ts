import { inject } from 'light-my-request';
import { http } from 'msw';

import {
  answerProductsByBarcode,
  productDetails,
  productRow,
} from '../testing/grocy/grocy-rows.ts';
import { GROCY_URLS, mockServer, setUpTestApp } from '../testing/test-app.ts';

// The product barcode match of a scanned code, ADR 0011. The code forms rule
// has a direct test in `code-forms.spec.ts`. This test shows that the create
// of a pending scan uses the rule.
const startApp = setUpTestApp();

describe('the product barcode match of a scan', () => {
  it('finds the product that Grocy holds under the 12-digit form of a 13-digit code with a leading zero', async () => {
    // Arrange
    // With the lookup on, a code that matches no product goes to Open Food
    // Facts. The test declares no Open Food Facts answer, so that call fails
    // the test through the shared setup.
    vi.stubEnv('BARCODE_LOOKUP', 'on');
    vi.stubEnv('OPEN_FACTS_URL', undefined);
    // Grocy holds the UPC-A code with 12 digits, as its own scanner gave it.
    const product = productDetails({
      has_childs: false,
      product: productRow({ id: 201, name: 'Peanut Butter Creamy' }),
    });
    mockServer.use(
      http.get(
        GROCY_URLS.productByBarcode,
        answerProductsByBarcode({ '012345678905': product }),
      ),
    );
    const express = await startApp();

    // Act
    // The camera decoder gives the UPC-A code as a 13-digit EAN with a
    // leading zero.
    const response = await inject(express, {
      body: { bookingType: 'purchase', code: '0012345678905' },
      method: 'POST',
      url: '/pending-scans',
    });

    // Assert
    // ADR 0014: a create answers 201. ADR 0011: the match treats the
    // 12-digit code and its 13-digit form with a leading zero as one code.
    // ADR 0010: a match sets the product.
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ productId: 201 });
  });
});
