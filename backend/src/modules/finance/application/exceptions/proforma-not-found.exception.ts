import { ApplicationException } from '@framework/application';

/**
 * The reference names no pro-forma finance sees now — none in series 20
 * dated on or after the start date. 404 `proforma-not-found`.
 */
export class ProformaNotFound extends ApplicationException {
  constructor(public readonly reference: string) {
    super(`No pro-forma ${reference} in the sales data`);
  }
}
