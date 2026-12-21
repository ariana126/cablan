import { ProformaSettlementSaved } from './proforma-settlement-saved.event';
import { DeliverySnapshot } from './settlement-snapshots';

/** A pro-forma's delivery schedule was saved again. */
export class ProformaDeliveriesChanged extends ProformaSettlementSaved<
  readonly DeliverySnapshot[]
> {}
