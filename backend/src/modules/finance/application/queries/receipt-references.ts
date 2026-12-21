import { Receipt, receiptLabel } from '@finance/domain/value/receipt';

import { ReceiptReference } from './proforma.read-model';

/** A receipt as a reference to it reads, from what the sales data answered (`receipts`), by its reference when it holds none. */
export function receiptReference(
  reference: string,
  receipts: readonly Receipt[],
): ReceiptReference {
  const receipt = receipts.find((each) => each.reference === reference) ?? null;
  return {
    reference,
    label: receiptLabel(receipt, reference),
    description: receipt?.description ?? null,
    inNosa: receipt !== null,
  };
}
