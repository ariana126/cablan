import { DomainEvent } from '@framework/domain';

import { LinkKind } from '../value/proforma-link';
import { ProformaSnapshot } from './proforma-snapshot';

/**
 * A pro-forma's link was removed (area 7b), with a reason. Its number and
 * customer's name are `null` when the sales data no longer holds it, as may
 * be the old one's number.
 */
export class ProformaLinkRemoved implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string | null,
    public readonly customerName: string | null,
    public readonly kind: LinkKind,
    public readonly linkedProforma: ProformaSnapshot,
    public readonly reason: string,
  ) {}
}
