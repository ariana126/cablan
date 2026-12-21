import { DomainException } from '@framework/domain';

/** A settlement row names no pro-forma finance sees now (series 20, from the start date on) — area 1's 404 `proforma-not-found`, raised by the account's own check order. */
export class SettlementProformaNotFound extends DomainException {
  constructor(public readonly proformaReference: string) {
    super(`No pro-forma ${proformaReference} in the sales data`);
  }
}
