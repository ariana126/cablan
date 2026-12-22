import { InvoiceTermsEvent } from './invoice-terms-event';

/** An invoice's terms were removed: nothing of it is owed any more. */
export class InvoiceTermsRemoved extends InvoiceTermsEvent {}
