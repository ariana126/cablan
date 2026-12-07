import { AppOrder } from '../../../core/orders/orders-gateway';
import { AppManufacturingInstruction } from '../../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { MiCodeOption } from '../mi-code-option';

/** An MI as the orders page needs it: its MI code and product; the rest is filler. */
export function manufacturingInstruction(
  id: string,
  miCode: string,
  productName = 'کابل 2.5',
): AppManufacturingInstruction {
  return {
    id,
    miCode,
    standardLength: 100,
    productId: 'p1',
    productName,
    productCode: null,
    components: [],
    standardBomCount: 0,
    currentStandardBomId: null,
  };
}

/** What the order dialogs offer: «1001» and «1002» of «کابل 2.5», «2001» of «کابل 4». */
export const MI_CODE_OPTIONS: readonly MiCodeOption[] = [
  { miCode: '1001', productName: 'کابل 2.5' },
  { miCode: '1002', productName: 'کابل 2.5' },
  { miCode: '2001', productName: 'کابل 4' },
];

/** «ORD-5001» holding «1001» and «1002», both of «کابل 2.5». */
export function order(overrides: Partial<AppOrder> = {}): AppOrder {
  return {
    id: 'o1',
    orderNumber: 'ORD-5001',
    miCodes: [
      {
        manufacturingInstructionId: 's1',
        miCode: '1001',
        productId: 'p1',
        productName: 'کابل 2.5',
      },
      {
        manufacturingInstructionId: 's2',
        miCode: '1002',
        productId: 'p1',
        productName: 'کابل 2.5',
      },
    ],
    dailyBomCount: 0,
    ...overrides,
  };
}
