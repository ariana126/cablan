import { readAsTheSystemAdmin } from '../common/observer';

/**
 * Which opaque reference each sales invoice of the scenario has (finance area 3b). It is looked up by
 * number in `GET finance/invoices` and never built; it is noted when found, because an invoice Nosa
 * no longer holds is listed without its number. Reset before every scenario.
 */
const noted = new Map<string, string>();

export const forgetTheInvoiceReferences = (): void => {
  noted.clear();
};

export const invoicePath = (reference: string): string =>
  `finance/invoices/${encodeURIComponent(reference)}`;

interface InvoicesListed {
  items: { reference: string; number: string | null }[];
}

/**
 * Whether `GET finance/invoices` lists the invoice, or did when the scenario found it. One issued
 * wholly from pro-formas is not listed.
 */
export const isListedWithoutAProforma = async (
  number: string,
): Promise<boolean> =>
  noted.has(number) ||
  (await readAsTheSystemAdmin<InvoicesListed>('finance/invoices')).items.some(
    (invoice) => invoice.number === number,
  );

/** The invoice's reference, read behind the scenes unless the scenario found it before. */
export const referenceOfTheInvoice = async (
  number: string,
): Promise<string> => {
  const known = noted.get(number);
  if (known !== undefined) {
    return known;
  }
  const { items } =
    await readAsTheSystemAdmin<InvoicesListed>('finance/invoices');
  const found = items.find((invoice) => invoice.number === number);
  if (!found) {
    throw new Error(
      `Invoice ${number} is not among the invoices without a pro-forma (they are: ` +
        `${items.map((invoice) => invoice.number ?? invoice.reference).join(', ') || 'none'}).`,
    );
  }
  noted.set(number, found.reference);
  return found.reference;
};
