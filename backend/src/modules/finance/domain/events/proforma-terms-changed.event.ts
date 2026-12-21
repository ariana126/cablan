import { ProformaSettlementSaved } from './proforma-settlement-saved.event';
import { SettlementTermSnapshot } from './settlement-snapshots';

/** A pro-forma's settlement terms were saved again. */
export class ProformaTermsChanged extends ProformaSettlementSaved<
  readonly SettlementTermSnapshot[] | null
> {}
