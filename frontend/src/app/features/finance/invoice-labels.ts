import { AppInvoiceRef, AppProformaInvoice } from '../../core/finance/proformas-gateway';

/**
 * Finance area 3's words for invoices (design `2026-12-21-finance-invoice-conversion-design.md`
 * §5.5; the pinned contract's "UI markup contract"). The acceptance suite reads them verbatim — the
 * «فاکتورها» table, the obligations' «فاکتور» column, the two dialogs' titles and the buttons that
 * open them — so a change here is a change of that contract. An invoice's number is an identifier:
 * Latin digits.
 */
export const INVOICE_STATUS_LABELS: Readonly<Record<AppProformaInvoice['status'], string>> = {
  converted: 'تبدیل‌شده',
  'not-converted': 'تبدیل‌نشده',
};

/** What a cell or a sentence says for no invoice at all. */
const NO_INVOICE = '-';

/** «10347», or «inv-10301 (در نوسا یافت نشد)» once Nosa no longer has its number; «-» for none. */
export function invoiceNumberText(invoice: AppInvoiceRef | null): string {
  if (invoice === null) {
    return NO_INVOICE;
  }
  return invoice.number ?? `${invoice.reference} (در نوسا یافت نشد)`;
}

/** An invoice inside a title or a button's name: its number, else its reference. */
export function invoiceName(invoice: AppInvoiceRef): string {
  return invoice.number ?? invoice.reference;
}

/** «تبدیل فاکتور 10347 به تعهد قطعی» — the conversion dialog's title and its row button's name. */
export function conversionTitle(invoice: AppInvoiceRef): string {
  return `تبدیل فاکتور ${invoiceName(invoice)} به تعهد قطعی`;
}

/** «برگشت تبدیل فاکتور 10347» — the undo dialog's title and its row button's name. */
export function undoTitle(invoice: AppInvoiceRef): string {
  return `برگشت تبدیل فاکتور ${invoiceName(invoice)}`;
}
