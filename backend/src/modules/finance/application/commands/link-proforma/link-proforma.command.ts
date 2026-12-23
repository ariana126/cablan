import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { LinkKind } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { Identity } from '@framework/domain';

/**
 * Records that a new pro-forma, `reference`, replaces or adds to the old one
 * `targetReference` (area 7b, design §5.4), by the signed-in user.
 * `expectedVersion` is the new one's as the user saw it,
 * `expectedTargetStatus` the old one's status, and `expectedEnding` what
 * they were shown a replacement would do to the old one, in Rial (an add-on
 * ignores it). `reason` is as typed.
 */
export class LinkProformaCommand {
  constructor(
    public readonly reference: string,
    public readonly kind: LinkKind,
    public readonly targetReference: string,
    public readonly expectedVersion: number,
    public readonly expectedTargetStatus: ProformaStatusName,
    public readonly reason: string | null,
    public readonly actorId: Identity,
    public readonly expectedEnding: {
      readonly toCredit: bigint;
      readonly released: bigint;
    } = NOTHING_FREED,
  ) {}
}
