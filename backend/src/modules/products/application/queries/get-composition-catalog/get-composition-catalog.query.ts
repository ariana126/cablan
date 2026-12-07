/**
 * Which of these components and materials are registered, with their names —
 * the one query `manufacturing-instructions`' `MiCompositionFactory` reads the
 * catalog through when it builds an MI's composition (ADR 0011). Ids that
 * resolve to nothing are left out of the answer.
 */
export class GetCompositionCatalogQuery {
  constructor(
    public readonly componentIds: readonly string[],
    public readonly materialIds: readonly string[],
  ) {}
}
