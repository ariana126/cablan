import { toDomain, toPersistence } from './order.repository';

describe('the order row mapping', () => {
  it('round-trips an order with its MI codes in assignment order', () => {
    const record = {
      id: 'order-1',
      orderNumber: 'ORD-5001',
      miCodes: [
        {
          manufacturingInstructionId: 'mi-2001',
          miCode: '2001',
          productId: 'product-cable-4',
          productName: 'کابل 4',
          productCode: 'P-1',
        },
        {
          manufacturingInstructionId: 'mi-1001',
          miCode: '1001',
          productId: 'product-cable-2.5',
          productName: 'کابل 2.5',
          productCode: 'P-1',
        },
      ],
    };

    const order = toDomain(record);

    expect(order.releaseEvents()).toEqual([]);
    expect(toPersistence(order)).toEqual(record);
  });
});
