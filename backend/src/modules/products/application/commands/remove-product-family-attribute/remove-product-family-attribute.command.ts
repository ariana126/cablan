import { Identity } from '@framework/domain';

export class RemoveProductFamilyAttributeCommand {
  constructor(
    public readonly familyId: Identity,
    public readonly attributeId: Identity,
  ) {}
}
