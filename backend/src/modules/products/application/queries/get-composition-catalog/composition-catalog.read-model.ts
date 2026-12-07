export class CatalogEntry {
  constructor(
    public readonly id: string,
    public readonly name: string,
  ) {}
}

/** The registered components and materials among those asked for. */
export class CompositionCatalog {
  constructor(
    public readonly components: readonly CatalogEntry[],
    public readonly materials: readonly CatalogEntry[],
  ) {}
}
