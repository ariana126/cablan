import { Identity, Role } from '@framework/domain';
import type { AllowedValue } from '@products/domain/value/allowed-values.vo';

export class AddProductFamilyAttributeCommand {
  constructor(
    public readonly familyId: Identity,
    public readonly attributeId: Identity,
    /** Its 0-based place in the tree; last when `undefined`. */
    public readonly position: number | undefined,
    /** Allowed in all branches. */
    public readonly values: readonly AllowedValue[],
    /** What each product of the family has of it. */
    public readonly productValues: readonly {
      readonly productId: Identity;
      readonly valueId: Identity;
    }[],
    /** The caller's current role (`null` for an unknown user). */
    public readonly editorRole: Role | null,
    /** Whether a person has seen what it does to the products, and agreed. */
    public readonly confirmed: boolean = false,
  ) {}
}
