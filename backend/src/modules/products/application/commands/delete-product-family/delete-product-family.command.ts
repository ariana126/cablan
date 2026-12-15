import { Identity } from '@framework/domain';

export class DeleteProductFamilyCommand {
  constructor(public readonly familyId: Identity) {}
}
