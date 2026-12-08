import { usePendingScansTestApp } from '../testing/pending-scans-test-app.ts';

const A_CODE = '7394376616037';
const A_PRODUCT_ID = 600;
const NO_SUCH_ID = 999;
const NOT_FOUND = { problem: { type: '/problems/not-found' } };

describe('PendingScansController', () => {
  const app = usePendingScansTestApp();

  beforeEach(async () => {
    await app.start('off');
  });

  describe('list', () => {
    test('returns every pending scan in the items envelope, most recent scan first', async () => {
      // Arrange
      // The more recent scan has the lower id, so only the scan time gives the
      // order.
      const recent = await app.store({
        code: A_CODE,
        scannedAt: '2026-01-02T00:00:00.000Z',
      });
      const older = await app.store({
        code: A_CODE,
        scannedAt: '2026-01-01T00:00:00.000Z',
      });

      // Act
      const result = await app.controller.list();

      // Assert
      // Source: ADR 0014. The list shape is an envelope `{"items": [...]}` and
      // nothing else. Source: issue #88. The full list is sorted by `scannedAt`
      // descending.
      expect(result).toStrictEqual({ items: [recent, older] });
    });

    test('returns an empty items envelope when the queue is empty', async () => {
      // Act
      const result = await app.controller.list();

      // Assert
      // Source: ADR 0014. The list shape is an envelope `{"items": [...]}` and
      // nothing else.
      expect(result).toStrictEqual({ items: [] });
    });
  });

  describe('read', () => {
    test('returns the row', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.read({ id: row.id });

      // Assert
      // Source: ADR 0014. A read answers with the resource.
      expect(result).toStrictEqual(row);
    });

    test('throws the not-found problem for an unknown id', async () => {
      // Act
      const call = app.controller.read({ id: NO_SUCH_ID });

      // Assert
      // Source: ADR 0014 and issue #88. When the id in the path names nothing,
      // the problem type is `/problems/not-found`.
      await expect(call).rejects.toMatchObject(NOT_FOUND);
    });
  });

  describe('update', () => {
    test('keeps an absent field as it is', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE, note: 'A note' });

      // Act
      const result = await app.controller.update({ id: row.id }, { amount: 5 });

      // Assert
      // Source: ADR 0014. In a `PATCH` body, an absent field stays as it is.
      expect(result).toMatchObject({ amount: 5, note: 'A note' });
    });

    test('clears each field that is null', async () => {
      // Arrange
      const row = await app.store({
        amount: 2,
        code: A_CODE,
        dueDate: '2027-01-01',
        locationId: 100,
        note: 'A note',
        price: 3,
        productGroupId: 300,
        productId: A_PRODUCT_ID,
        quantityUnitId: 400,
        stockEntryId: 'a-stock-id',
        storeId: 200,
        toLocationId: 101,
        writeInName: 'A name',
      });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        {
          amount: null,
          dueDate: null,
          locationId: null,
          note: null,
          price: null,
          productGroupId: null,
          productId: null,
          quantityUnitId: null,
          stockEntryId: null,
          storeId: null,
          toLocationId: null,
          writeInName: null,
        },
      );

      // Assert
      // Source: ADR 0014. In a `PATCH` body, a field set to `null` clears it.
      expect(result).toMatchObject({
        amount: null,
        dueDate: null,
        locationId: null,
        note: null,
        price: null,
        productGroupId: null,
        productId: null,
        quantityUnitId: null,
        stockEntryId: null,
        storeId: null,
        toLocationId: null,
        writeInName: null,
      });
    });

    test('sets each writable field of the body', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });
      const body = {
        amount: 2,
        code: '4011',
        dueDate: '2027-01-01',
        locationId: 100,
        note: 'A note',
        price: 3,
        priceType: 'total',
        productGroupId: 300,
        quantityUnitId: 400,
        spoiled: true,
        stockEntryId: 'a-stock-id',
        storeId: 200,
        toLocationId: 101,
        writeInName: 'A name',
      } as const;

      // Act
      const result = await app.controller.update({ id: row.id }, body);

      // Assert
      // Source: ADR 0010 and issue #88. An update is a JSON merge patch on any
      // writable field.
      expect(result).toMatchObject(body);
    });

    test('stores the update', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.update({ id: row.id }, { amount: 5 });

      // Assert
      // Source: ADR 0014. The body of a change is the resource as stored.
      await expect(app.controller.read({ id: row.id })).resolves.toStrictEqual(
        result,
      );
    });

    test('clears the error of the row', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE, error: 'A Grocy message' });

      // Act
      const result = await app.controller.update({ id: row.id }, { amount: 5 });

      // Assert
      // Source: ADR 0010 and issue #88. An update of the row clears the error.
      expect(result.error).toBeNull();
    });

    test('throws the not-found problem for an unknown id', async () => {
      // Act
      const call = app.controller.update({ id: NO_SUCH_ID }, { amount: 5 });

      // Assert
      // Source: ADR 0014 and issue #88. When the id in the path names nothing,
      // the problem type is `/problems/not-found`.
      await expect(call).rejects.toMatchObject(NOT_FOUND);
    });

    test('throws the validation problem when the update clears the code and the row has no product', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });

      // Act
      const call = app.controller.update({ id: row.id }, { code: null });

      // Assert
      // Source: ADR 0010. The pending scan needs a code or a product. Source:
      // issue #88. A body with neither is the validation problem.
      await expect(call).rejects.toMatchObject({
        problem: { type: '/problems/validation' },
      });
    });

    test.each([
      { from: 'purchase', to: 'inventory' },
      { from: 'purchase', to: 'consume' },
      { from: 'inventory', to: 'purchase' },
      { from: 'consume', to: 'purchase' },
      { from: 'transfer', to: 'inventory' },
    ] as const)(
      'throws the booking-type-fixed problem for a change from $from to $to',
      async ({ from, to }) => {
        // Arrange
        const row = await app.store({ bookingType: from, code: A_CODE });

        // Act
        const call = app.controller.update({ id: row.id }, { bookingType: to });

        // Assert
        // Source: ADR 0010. An update can change the booking type between
        // `consume` and `transfer`, and no other change. Source: issue #88. The
        // problem type is `/problems/booking-type-fixed`.
        await expect(call).rejects.toMatchObject({
          problem: { type: '/problems/booking-type-fixed' },
        });
      },
    );

    test.each([
      { from: 'consume', to: 'transfer' },
      { from: 'transfer', to: 'consume' },
    ] as const)(
      'changes the booking type from $from to $to and keeps the other fields',
      async ({ from, to }) => {
        // Arrange
        const row = await app.store({
          bookingType: from,
          code: A_CODE,
          spoiled: true,
          toLocationId: 101,
        });

        // Act
        const result = await app.controller.update(
          { id: row.id },
          { bookingType: to },
        );

        // Assert
        // Source: ADR 0010. An update can change the booking type between
        // `consume` and `transfer`. The row keeps all its fields on that
        // change.
        expect(result).toMatchObject({
          bookingType: to,
          code: A_CODE,
          spoiled: true,
          toLocationId: 101,
        });
      },
    );

    test('accepts a body that repeats the booking type of the row', async () => {
      // Arrange
      const row = await app.store({ bookingType: 'purchase', code: A_CODE });

      // Act
      const result = await app.controller.update(
        { id: row.id },
        { bookingType: 'purchase' },
      );

      // Assert
      // Source: issue #88. The update refuses a change of `bookingType`. The
      // same booking type is no change.
      expect(result.bookingType).toBe('purchase');
    });
  });

  describe('delete', () => {
    test('returns the row as it was before the delete', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });

      // Act
      const result = await app.controller.delete({ id: row.id });

      // Assert
      // Source: ADR 0014. A delete answers with the resource as it was before
      // the delete.
      expect(result).toStrictEqual(row);
    });

    test('removes the row', async () => {
      // Arrange
      const row = await app.store({ code: A_CODE });

      // Act
      await app.controller.delete({ id: row.id });

      // Assert
      // Source: ADR 0010. A rejected pending scan leaves the queue.
      await expect(app.controller.read({ id: row.id })).rejects.toMatchObject(
        NOT_FOUND,
      );
    });

    test('throws the not-found problem for an unknown id', async () => {
      // Act
      const call = app.controller.delete({ id: NO_SUCH_ID });

      // Assert
      // Source: ADR 0014 and issue #88. When the id in the path names nothing,
      // the problem type is `/problems/not-found`.
      await expect(call).rejects.toMatchObject(NOT_FOUND);
    });
  });
});
