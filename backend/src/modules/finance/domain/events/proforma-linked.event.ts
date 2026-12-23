import { DomainEvent } from '@framework/domain';

import { LinkKind } from '../value/proforma-link';
import { ProformaSnapshot } from './proforma-snapshot';

/**
 * A new pro-forma was recorded as replacing, or adding to, an old one
 * (area 7b): the new one's reference, number and customer's name as they
 * stood, the old one, and the reason (`null` for an add-on given none).
 */
export class ProformaLinked implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string,
    public readonly customerName: string | null,
    public readonly kind: LinkKind,
    public readonly linkedProforma: ProformaSnapshot,
    public readonly reason: string | null,
  ) {}
}
