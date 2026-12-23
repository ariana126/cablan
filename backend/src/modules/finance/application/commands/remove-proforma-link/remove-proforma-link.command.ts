import { Identity } from '@framework/domain';

/** Removes the link in force of the new pro-forma `reference` (area 7b, design §5.4), at the version the user saw, with a reason as typed. */
export class RemoveProformaLinkCommand {
  constructor(
    public readonly reference: string,
    public readonly expectedVersion: number,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
