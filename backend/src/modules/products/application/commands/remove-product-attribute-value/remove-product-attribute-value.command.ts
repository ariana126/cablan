import { Identity } from '@framework/domain';

export class RemoveProductAttributeValueCommand {
  constructor(
    public readonly attributeId: Identity,
    public readonly valueId: Identity,
  ) {}
}
