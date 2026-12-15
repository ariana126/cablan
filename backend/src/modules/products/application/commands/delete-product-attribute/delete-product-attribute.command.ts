import { Identity } from '@framework/domain';

export class DeleteProductAttributeCommand {
  constructor(public readonly attributeId: Identity) {}
}
