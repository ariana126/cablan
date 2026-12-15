import { DependentRecord, RecordDependencies } from '@framework/application';
import { Product } from '@products/domain/product.aggregate';

/**
 * What keeps a change reaching several products from being anyone's to make:
 * one `product-in-use` per product another record references, by its full
 * name, with that product's own dependents (its MIs). Empty when none is.
 */
export async function dependentsThroughProducts(
  products: readonly Product[],
  recordDependencies: RecordDependencies,
): Promise<DependentRecord[]> {
  const dependents: DependentRecord[] = [];
  for (const product of products) {
    const ofProduct = await recordDependencies.dependentsOf({
      type: 'Product',
      id: product.id.asString(),
    });
    if (ofProduct.length === 0) {
      continue;
    }
    dependents.push({
      kind: 'product-in-use',
      name: product.fullName().asString(),
    });
    for (const { kind, count, names } of ofProduct) {
      dependents.push(
        ...names.map((name) => ({ kind, name })),
        ...Array.from({ length: count - names.length }, () => ({
          kind,
          name: null,
        })),
      );
    }
  }
  return dependents;
}
