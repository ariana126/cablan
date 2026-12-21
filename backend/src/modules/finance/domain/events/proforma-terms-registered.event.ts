import { ProformaSettlementSaved } from './proforma-settlement-saved.event';
import { SettlementTermSnapshot } from './settlement-snapshots';

/** A pro-forma's first settlement terms were saved (`before` is `null`). */
export class ProformaTermsRegistered extends ProformaSettlementSaved<
  readonly SettlementTermSnapshot[] | null
> {}
