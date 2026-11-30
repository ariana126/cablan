import { DependentsProbe, RecordDependencies } from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubCorrectionPropagator } from '@framework/application/support/stub-correction-propagator';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { Identity } from '@framework/domain';
import { ProductFolderDependentsProbe } from '@products/application/service/product-folder-dependents.probe';
import { ProductTree } from '@products/application/service/product-tree';
import { Product } from '@products/domain/product.aggregate';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductComponentLine } from '@products/domain/value/product-component-line.vo';
import { ProductMaterialLine } from '@products/domain/value/product-material-line.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { InMemoryProductFolderRepository } from './in-memory-product-folder-repository';
import { InMemoryProductRepository } from './in-memory-product-repository';
import { LockObservingProbe } from './lock-observing-probe';
import { RecordingProductTreeLock } from './recording-product-tree-lock';

/**
 * A product named `name`, coded `code`, at the end of `location` — named by
 * path unless `naming` says otherwise — with a one-line composition no spec
 * of the tree cares about — events released.
 */
export function productAt(
  location: TreePath,
  name: string,
  code: string,
  naming: ProductNaming = ProductNaming.path(),
): Product {
  const product = Product.register(
    ProductName.fromString(name),
    TreeNodeCode.fromString(code),
    location,
    [
      ProductComponentLine.of(Identity.new(), 'هادی', [
        ProductMaterialLine.of(Identity.new(), 'مس'),
      ]),
    ],
    naming,
  );
  product.releaseEvents();
  return product;
}

/**
 * The product tree as a handler spec drives it: the two in-memory
 * repositories, the tree service over them, a lock that notes what it was
 * asked, and `RecordDependencies` whose probes are the other modules' (a stub
 * answering for products) and the real folder probe — with a correction
 * propagator noting what it was handed.
 */
export function productTreeWorld() {
  const folders = new InMemoryProductFolderRepository();
  const products = new InMemoryProductRepository();
  const tree = new ProductTree(folders, products);
  const lock = new RecordingProductTreeLock();
  const unitOfWork = new ImmediateUnitOfWork();
  const productProbes = new StubDependentsProbe();
  const propagator = new StubCorrectionPropagator();
  const lockObserver = new LockObservingProbe(products);
  const probes: DependentsProbe[] = [productProbes, lockObserver];
  const recordDependencies = new RecordDependencies(probes, [propagator]);
  probes.push(new ProductFolderDependentsProbe(tree, recordDependencies));
  /** Puts `product` in use: a standard BOM `miCode` references it. */
  const inUse = (product: Product, miCode = 'MI-100'): Product => {
    productProbes.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'standard-bom', name: miCode },
    ]);
    return product;
  };
  /** Seeds a product named `name`, coded `code`, in `folder` (the root for `null`). */
  const productIn = (
    folder: ProductFolder | null,
    name: string,
    code: string,
    naming: ProductNaming = ProductNaming.path(),
  ): Product =>
    products.seed(productAt(folders.locationIn(folder), name, code, naming));
  return {
    folders,
    products,
    tree,
    lock,
    unitOfWork,
    recordDependencies,
    propagator,
    lockObserver,
    inUse,
    productIn,
  };
}
