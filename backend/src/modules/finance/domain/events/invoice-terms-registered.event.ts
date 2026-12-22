import { InvoiceTermsSaved } from './invoice-terms-saved.event';

/** An invoice's terms were saved with none in force: its first, or after a removal (`before` is `null`). */
export class InvoiceTermsRegistered extends InvoiceTermsSaved {}
