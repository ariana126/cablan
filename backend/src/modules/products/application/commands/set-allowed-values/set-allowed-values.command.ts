import { Identity, Role } from '@framework/domain';
import type { AllowedValue } from '@products/domain/value/allowed-values.vo';

export class SetAllowedValuesCommand {
  constructor(
    public readonly familyId: Identity,
    public readonly attributeId: Identity,
    /** A value for each attribute before it, in tree order; `null` for all branches. */
    public readonly branch: readonly Identity[] | null,
    /** The whole list; `null` drops the branch's own. */
    public readonly values: readonly AllowedValue[] | null,
    /** The caller's current role (`null` for an unknown user). */
    public readonly editorRole: Role | null,
    /** Whether a person has seen what it does to the products, and agreed. */
    public readonly confirmed: boolean = false,
  ) {}
}
