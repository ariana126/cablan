import { ConvertedInvoiceStanding } from './proforma-flags';

/**
 * How many invoices a pro-forma has: each one the sales data links to it now,
 * and each of an active conversion it no longer links.
 */
export function invoiceCountOf(
  linked: readonly { readonly reference: string }[],
  activeConversions: readonly ConvertedInvoiceStanding[],
): number {
  return new Set([
    ...linked.map(({ reference }) => reference),
    ...activeConversions.map(({ invoiceReference }) => invoiceReference),
  ]).size;
}
