import {
  knownBarcode,
  productRead,
  unknownBarcode,
} from '../testing/fake-grocy.ts';
import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const A_PURCHASE_SCAN = { bookingType: 'purchase', code: A_CODE } as const;
const AN_INVENTORY_SCAN = { bookingType: 'inventory', code: A_CODE } as const;
const THE_PRODUCT = { id: A_PRODUCT_ID };

describe('PendingScansController create, the repeat rule', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  describe('a repeat scan', () => {
    test('adds one to the open row and returns that row when the barcode has no amount', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const open = await app.store({ amount: 2, code: A_CODE });

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A new scan with the code of an open row of the same
      // booking type adds to that row. The merge adds one when the barcode has
      // no amount.
      expect(result).toMatchObject({ amount: 3, id: open.id });
    });

    test('adds the barcode amount to the open row when the barcode has an amount', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT, { amount: 4 }));
      const open = await app.store({ amount: 2, code: A_CODE });

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. The merge adds the barcode amount when the barcode
      // has one.
      expect(result).toMatchObject({ amount: 6, id: open.id });
    });

    test('sets the status 200', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      await app.store({ code: A_CODE });

      // Act
      await app.controller.create(A_PURCHASE_SCAN, app.request, app.response);

      // Assert
      // Source: issue #88, the repeat rule. The create adds to the row and
      // returns it with `200` in place of `201`.
      expect(app.response.statusCode).toBe(200);
    });

    test('adds to the open row that holds the other form of the code', async () => {
      // Arrange
      app.externalSystems.use(
        unknownBarcode('0123456789012'),
        unknownBarcode('123456789012'),
      );
      const open = await app.store({ amount: 2, code: '123456789012' });

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', code: '0123456789012' },
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0011. The repeat rule treats a 12-digit code and its
      // 13-digit form with a leading zero as one code.
      expect(result).toMatchObject({ amount: 3, id: open.id });
    });

    test('moves the row to the top of the list', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const open = await app.store({
        code: A_CODE,
        scannedAt: '2026-01-01T00:00:00.000Z',
      });
      await app.store({
        code: '4011',
        scannedAt: '2026-01-02T00:00:00.000Z',
      });

      // Act
      await app.controller.create(A_PURCHASE_SCAN, app.request, app.response);

      // Assert
      // Source: issue #88. A merged repeat scan sets `scannedAt` to now, and a
      // repeat scan moves the row to the top.
      const { items } = await app.controller.list();
      expect(items[0]?.id).toBe(open.id);
    });

    test('adds to the newest matching row', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const newest = await app.store({
        amount: 2,
        code: A_CODE,
        scannedAt: '2026-01-02T00:00:00.000Z',
      });
      await app.store({
        amount: 5,
        code: A_CODE,
        scannedAt: '2026-01-01T00:00:00.000Z',
      });

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A repeat scan adds its amount to the newest matching
      // row.
      expect(result).toMatchObject({ amount: 3, id: newest.id });
    });

    test('creates a new row when the open row has another booking type', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const other = await app.store({
        bookingType: 'inventory',
        code: A_CODE,
      });

      // Act
      const result = await app.controller.create(
        A_PURCHASE_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A repeat scan adds to an open row of the same booking
      // type.
      expect(result.id).not.toBe(other.id);
    });

    test('creates a new row when the open row has no code', async () => {
      // Arrange
      app.externalSystems.use(productRead(A_PRODUCT_ID));
      const other = await app.store({ productId: A_PRODUCT_ID });

      // Act
      const result = await app.controller.create(
        { bookingType: 'purchase', productId: A_PRODUCT_ID },
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A row with no code is never a merge target.
      expect(result.id).not.toBe(other.id);
    });
  });

  describe('a repeat Inventory scan', () => {
    test('returns the open row of the product with no change', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));
      const open = await app.store({
        amount: 5,
        bookingType: 'inventory',
        code: A_CODE,
        productId: A_PRODUCT_ID,
      });

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. A repeat Inventory scan of a product changes nothing
      // on its row.
      expect(result).toStrictEqual(open);
    });

    test('returns the open row of the product for another code of that product', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));
      const open = await app.store({
        bookingType: 'inventory',
        code: '4011',
        productId: A_PRODUCT_ID,
      });

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: ADR 0010. One product has at most one open Inventory pending
      // scan.
      expect(result).toStrictEqual(open);
    });

    test('creates a new row when the open row of the product has no code', async () => {
      // Arrange
      app.externalSystems.use(knownBarcode(A_CODE, THE_PRODUCT));
      const other = await app.store({
        bookingType: 'inventory',
        productId: A_PRODUCT_ID,
      });

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88. A row with no code is never a merge target.
      expect(result.id).not.toBe(other.id);
    });

    test('returns the open row with no change for a code with no product', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      const open = await app.store({ bookingType: 'inventory', code: A_CODE });

      // Act
      const result = await app.controller.create(
        AN_INVENTORY_SCAN,
        app.request,
        app.response,
      );

      // Assert
      // Source: issue #88, the repeat rule. A row with the same `bookingType`
      // and code is the target. Inventory: change nothing and return the row.
      expect(result).toStrictEqual(open);
    });

    test('sets the status 200', async () => {
      // Arrange
      app.externalSystems.use(unknownBarcode(A_CODE));
      await app.store({ bookingType: 'inventory', code: A_CODE });

      // Act
      await app.controller.create(AN_INVENTORY_SCAN, app.request, app.response);

      // Assert
      // Source: issue #88, the repeat rule. The create returns the row with
      // `200` in place of `201`.
      expect(app.response.statusCode).toBe(200);
    });
  });
});
