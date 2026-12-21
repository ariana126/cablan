import { ProformaSettlementSaved } from './proforma-settlement-saved.event';
import { DeliverySnapshot } from './settlement-snapshots';

/** A delivery schedule was saved for a pro-forma that had none (`before` is `[]`). */
export class ProformaDeliveriesRegistered extends ProformaSettlementSaved<
  readonly DeliverySnapshot[]
> {}
