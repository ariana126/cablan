import { DependentsProbe, RecordDependencies } from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubCorrectionPropagator } from '@framework/application/support/stub-correction-propagator';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { Identity } from '@framework/domain';
import { ProductClassificationDependentsProbe } from '@products/application/service/product-classification-dependents.probe';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductFolderDependentsProbe } from '@products/application/service/product-folder-dependents.probe';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTree } from '@products/application/service/product-tree';
import { Product } from '@products/domain/product.aggregate';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import {
  AllowedValue,
  AllowedValues,
} from '@products/domain/value/allowed-values.vo';
import { ProductClassification } from '@products/domain/value/product-classification.vo';
import { ProductFamilyDefinition } from '@products/domain/value/product-family-definition.vo';
import { ProductFullName } from '@products/domain/value/product-full-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { InMemoryProductAttributeRepository } from './in-memory-product-attribute-repository';
import { InMemoryProductFamilyRepository } from './in-memory-product-family-repository';
import { InMemoryProductFolderRepository } from './in-memory-product-folder-repository';
import { InMemoryProductRepository } from './in-memory-product-repository';
import { InMemoryTemporaryProductRegistrationRepository } from './in-memory-temporary-product-registration-repository';
import { LockObservingProbe } from './lock-observing-probe';
import { RecordingProductTreeLock } from './recording-product-tree-lock';

/** A list of allowed values by name; one in `hidden` is not part of the name. */
export interface AllowedList {
  readonly of: string;
  readonly in?: readonly string[];
  readonly values: readonly string[];
  readonly hidden?: readonly string[];
}

/**
 * The classification and the product tree as a handler spec drives them:
 * in-memory repositories, the real services over them, a lock noting what it
 * was asked, and `RecordDependencies` with this module's real probes beside a
 * stub answering for the modules that reference products. Attributes, values
 * and families are spoken of by name; within one world no two share one.
 */
export class ProductClassificationWorld {
  readonly attributes = new InMemoryProductAttributeRepository();
  readonly families = new InMemoryProductFamilyRepository();
  readonly folders = new InMemoryProductFolderRepository();
  readonly products = new InMemoryProductRepository();
  readonly temporaryRegistrations =
    new InMemoryTemporaryProductRegistrationRepository();
  readonly lock = new RecordingProductTreeLock();
  readonly unitOfWork = new ImmediateUnitOfWork();
  readonly propagator = new StubCorrectionPropagator();
  readonly lockObserver = new LockObservingProbe(this.products);
  readonly tree = new ProductTree(this.folders, this.products);
  readonly classifications = new ProductClassifications(
    this.attributes,
    this.families,
  );
  readonly recordDependencies: RecordDependencies;
  readonly structure: ProductStructureChanges;
  private readonly productProbes = new StubDependentsProbe();

  constructor() {
    const probes: DependentsProbe[] = [this.productProbes, this.lockObserver];
    this.recordDependencies = new RecordDependencies(probes, [this.propagator]);
    probes.push(
      new ProductFolderDependentsProbe(this.tree, this.recordDependencies),
      new ProductClassificationDependentsProbe(this.families, this.products),
    );
    this.structure = new ProductStructureChanges(
      this.products,
      this.folders,
      this.recordDependencies,
    );
  }

  /**
   * «کابل شبکه» as the approved examples define it: five attributes, «مقطع
   * هادی» allowing other values under «CCA», «ساده» not part of the name.
   */
  static withNetworkCable(): ProductClassificationWorld {
    const world = new ProductClassificationWorld();
    world.attribute('جنس هادی', 'مس', 'CCA');
    world.attribute('مقطع هادی', '0.40', '0.45', '0.50', '0.52', '0.60');
    world.attribute('نوع کابل', 'ساده', 'ترکیبی');
    world.attribute('ساختار کابل', 'U/UTP', 'U/FTP');
    world.attribute('مارک', 'Legrand');
    world.family(
      'کابل شبکه',
      ['جنس هادی', 'مقطع هادی', 'نوع کابل', 'ساختار کابل', 'مارک'],
      [
        { of: 'جنس هادی', values: ['مس', 'CCA'] },
        {
          of: 'مقطع هادی',
          in: ['مس'],
          values: ['0.40', '0.45', '0.50', '0.52'],
        },
        { of: 'مقطع هادی', in: ['CCA'], values: ['0.40', '0.50', '0.60'] },
        { of: 'نوع کابل', values: ['ساده', 'ترکیبی'], hidden: ['ساده'] },
        { of: 'ساختار کابل', values: ['U/UTP', 'U/FTP'] },
        { of: 'مارک', values: ['Legrand'] },
      ],
      ['نوع کابل', 'جنس هادی', 'مقطع هادی', 'ساختار کابل', 'مارک'],
    );
    return world;
  }

  attribute(name: string, ...values: string[]): ProductAttribute {
    return this.attributes.seed(
      ProductAttribute.fromPersistence(
        Identity.new(),
        TreeNodeName.fromString(name),
        values.map((value) => ({
          id: Identity.new(),
          name: TreeNodeName.fromString(value),
        })),
      ),
    );
  }

  family(
    name: string,
    treeOrder: readonly string[],
    lists: readonly AllowedList[],
    nameOrder: readonly string[] = treeOrder,
  ): ProductFamily {
    return this.families.seed(
      ProductFamily.fromPersistence(
        Identity.new(),
        ProductFamilyDefinition.of(
          TreeNodeName.fromString(name),
          this.ids(nameOrder),
          AllowedValues.of(
            this.ids(treeOrder),
            lists.map((list) => ({
              attributeId: this.idOf(list.of),
              branch: list.in === undefined ? null : this.ids(list.in),
              values: this.allowed(list.values, list.hidden),
            })),
          ),
        ),
      ),
    );
  }

  allowed(
    values: readonly string[],
    hidden: readonly string[] = [],
  ): AllowedValue[] {
    return values.map((value) => ({
      valueId: this.idOf(value),
      showInName: !hidden.includes(value),
    }));
  }

  /** The id of the attribute or value called `name`. */
  idOf(name: string): string {
    const named = this.attributes
      .all()
      .map((each) => each.asNamed())
      .flatMap((each) => [each, ...each.values]);
    const found = named.find((each) => each.name === name);
    if (found === undefined) {
      throw new Error(`Nothing is named ${name} (spec)`);
    }
    return found.id;
  }

  ids(names: readonly string[]): string[] {
    return names.map((name) => this.idOf(name));
  }

  identity(name: string): Identity {
    return Identity.fromString(this.idOf(name));
  }

  identities(names: readonly string[]): Identity[] {
    return names.map((name) => this.identity(name));
  }

  familyNamed(name: string): ProductFamily {
    const found = this.families
      .all()
      .find((each) => each.definition().name().asString() === name);
    if (found === undefined) {
      throw new Error(`No family is named ${name} (spec)`);
    }
    return found;
  }

  /**
   * A product of the family `familyName` with `values`, in tree order, its
   * folders made — automatically named unless `name` is given.
   */
  async product(
    familyName: string,
    values: readonly string[],
    name?: string,
  ): Promise<Product> {
    const family = this.familyNamed(familyName);
    const classification = ProductClassification.of(
      family.id,
      family
        .definition()
        .treeOrder()
        .map((attributeId, index) => ({
          attributeId,
          valueId: this.idOf(values[index]),
        })),
    );
    const { location, code, missingFolders } = await this.tree.placeFor(
      [familyName, ...values].map((each) => TreeNodeName.fromString(each)),
    );
    for (const folder of missingFolders) {
      this.folders.seed(folder);
    }
    return this.products.seed(
      Product.register(
        classification,
        name === undefined
          ? ProductFullName.automatic(
              family
                .definition()
                .automaticNameOf(
                  classification,
                  await this.classifications.names(),
                ),
            )
          : ProductFullName.fromStored(name, 'manual'),
        code,
        location,
      ),
    );
  }

  /** A product carried over from before families existed, at the root. */
  unclassified(name: string, code: string | null): Product {
    return this.products.seed(
      Product.fromPersistence(
        Identity.new(),
        ProductFullName.fromStored(name, 'manual'),
        code === null ? null : TreeNodeCode.fromStored(code),
        { folderId: null, fullCode: code },
        null,
      ),
    );
  }

  /** Puts `product` in use: the MI `miCode` references it. */
  inUse(product: Product, miCode = 'MI-100'): Product {
    this.productProbes.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'manufacturing-instruction', name: miCode },
    ]);
    return product;
  }

  /** The folders a product is in, by name: «کابل شبکه › مس › …». */
  async pathOf(product: Product): Promise<string> {
    const names: string[] = [];
    let id = product.folderId();
    while (id !== null) {
      const folder: ProductFolder = await this.folders.get(id);
      names.unshift(folder.name().asString());
      id = folder.parentId();
    }
    return names.join(' › ');
  }

  /** Every folder, as «name code», in no particular order. */
  async folderNames(): Promise<string[]> {
    const folders = await this.folders.list();
    return folders.map(
      (folder) => `${folder.name().asString()} ${folder.code().asString()}`,
    );
  }
}
