import { Identity } from '@framework/domain';

import { ProductFullNamesClash } from '../exceptions/product-full-names-clash.exception';
import { ProductTreeParentFull } from '../exceptions/product-tree-parent-full.exception';
import { Product } from '../product.aggregate';
import { ProductFolder } from '../product-folder.aggregate';
import { ClassificationNames } from '../value/classification-names';
import {
  ChosenValue,
  ProductClassification,
} from '../value/product-classification.vo';
import { ProductFamilyDefinition } from '../value/product-family-definition.vo';
import { TreeNodeName } from '../value/tree-node-name.vo';
import { TreePath, TreeSegment } from '../value/tree-path.vo';
import { ProductTreePlacement, TreeSibling } from './product-tree-placement';

/** The values products are given for an attribute added to their family. */
export interface AddedValues {
  readonly attributeId: string;
  readonly valueByProduct: ReadonlyMap<string, string>;
}

/** A family before and after a change, with the products it has. */
export interface FamilyChange {
  readonly before: ProductFamilyDefinition;
  readonly after: ProductFamilyDefinition;
  /** What its attributes and values are called after the change. */
  readonly names: ClassificationNames;
  /** Its products, in the order they were registered: codes are given in it. */
  readonly products: readonly Product[];
  readonly added?: AddedValues;
}

/** What a change makes of one product; nothing is changed in it yet. */
export interface ProductPlacement {
  readonly product: Product;
  /** The folder names it is in, from the family's down. */
  readonly previousPath: readonly string[];
  readonly path: readonly string[];
  readonly fullName: string;
  /** `null`, as `location`, where a folder on its way has no place. */
  readonly fullCode: string | null;
  readonly location: TreePath | null;
  /** Its automatic name after the change, whether it is named by it or not. */
  readonly automaticName: string;
  /** Its value of the attribute the change adds. */
  readonly addedValue: ChosenValue | null;
}

export interface FolderRenaming {
  readonly folder: ProductFolder;
  readonly name: TreeNodeName;
}

/** A product with the folders it is in and its values after the change. */
interface SortedProduct {
  readonly product: Product;
  readonly trail: readonly ProductFolder[];
  readonly classification: ProductClassification;
}

/** A folder's place in the tree: what it stands for, and is called. */
interface FolderStep {
  readonly key: string;
  readonly name: TreeNodeName;
}

/**
 * The folders of one family as a change leaves them: those that stay, under
 * the names they have now, and those made as products ask for them.
 */
class PlannedFolders {
  readonly created: ProductFolder[] = [];
  readonly renamed: FolderRenaming[] = [];
  /** The first folder found full, if any. */
  full: ProductTreeParentFull | null = null;

  private readonly segments = new Map<string, TreeSegment | null>();
  private readonly codesIn = new Map<string, TreeSibling[]>();

  constructor(private readonly kept: ReadonlyMap<string, ProductFolder>) {
    for (const folder of kept.values()) {
      this.addTo(folder.parentId(), folder);
    }
  }

  /** The path through `steps`; `null` when one finds its parent full. */
  pathThrough(steps: readonly FolderStep[]): TreePath | null {
    let path = TreePath.root();
    for (const step of steps) {
      const segment = this.segmentOf(step, path.folderId());
      if (segment === null) {
        return null;
      }
      path = path.extendedWith(segment);
    }
    return path;
  }

  private segmentOf(
    { key, name }: FolderStep,
    parentId: Identity | null,
  ): TreeSegment | null {
    const known = this.segments.get(key);
    if (known !== undefined) {
      return known;
    }
    const folder = this.kept.get(key) ?? this.made(name, parentId);
    if (folder !== null && !folder.name().equals(name)) {
      this.renamed.push({ folder, name });
    }
    const segment =
      folder === null ? null : { ...folder.asSegment(), name: name.asString() };
    this.segments.set(key, segment);
    return segment;
  }

  private made(
    name: TreeNodeName,
    parentId: Identity | null,
  ): ProductFolder | null {
    const parent = parentId?.asString() ?? null;
    try {
      const code = ProductTreePlacement.smallestFreeCode(
        this.codesIn.get(parent ?? '') ?? [],
        parent,
      );
      const folder = ProductFolder.make(parentId, name, code);
      this.created.push(folder);
      this.addTo(parentId, folder);
      return folder;
    } catch (error) {
      // Kept for later: what else is wrong with the change is told first.
      if (error instanceof ProductTreeParentFull) {
        this.full ??= error;
        return null;
      }
      throw error;
    }
  }

  private addTo(parentId: Identity | null, folder: ProductFolder): void {
    const parent = parentId?.asString() ?? '';
    this.codesIn.set(parent, [
      ...(this.codesIn.get(parent) ?? []),
      folder.asSegment(),
    ]);
  }
}

/**
 * Everything a change of the classification does to the product tree, worked
 * out whole and without changing anything: which products take another name,
 * code or folder, and which folders are made, renamed and removed for them.
 * Every kind of change — a value renamed or hidden, a family renamed or
 * reordered, an attribute added — is the same question asked of the family
 * before and after it.
 *
 * A folder is the values chosen from the family down to it, whatever they are
 * called, so it stays, code and all, while those do. A new tree order is the
 * exception: below the family's own, every folder is built anew. New folders
 * take the smallest free codes in the order products were registered, the
 * folders removed counting for nothing.
 */
export class ProductStructurePlan {
  private constructor(
    private readonly all: readonly ProductPlacement[],
    private readonly created: readonly ProductFolder[],
    private readonly renamed: readonly FolderRenaming[],
    private readonly removed: readonly ProductFolder[],
    private readonly full: ProductTreeParentFull | null,
  ) {}

  /** The plan of one change over all the families it touches. */
  static of(
    changes: readonly FamilyChange[],
    folders: readonly ProductFolder[],
  ): ProductStructurePlan {
    const plans = changes
      .filter(({ products }) => products.length > 0)
      .map((change) => ProductStructurePlan.ofFamily(change, folders));
    return new ProductStructurePlan(
      plans.flatMap((plan) => plan.all),
      plans.flatMap((plan) => plan.created),
      plans.flatMap((plan) => plan.renamed),
      plans.flatMap((plan) => plan.removed),
      plans.find((plan) => plan.full !== null)?.full ?? null,
    );
  }

  /** The products whose full name, full code or path changes. */
  public affected(): ProductPlacement[] {
    return this.all.filter(
      ({ product, fullName, fullCode, path, previousPath }) =>
        fullName !== product.fullName().asString() ||
        fullCode !== product.fullCode() ||
        path.join('\n') !== previousPath.join('\n'),
    );
  }

  /** The products to save: those affected, and those only changing folder or values. */
  public placements(): ProductPlacement[] {
    const affected = new Set(this.affected());
    return this.all.filter(
      (each) =>
        affected.has(each) ||
        each.addedValue !== null ||
        each.location?.folderId()?.asString() !==
          each.product.folderId()?.asString(),
    );
  }

  /** The folders to make, each after its parent. */
  public createdFolders(): readonly ProductFolder[] {
    return this.created;
  }

  public renamedFolders(): readonly FolderRenaming[] {
    return this.renamed;
  }

  /** The folders to remove, each before its parent. */
  public removedFolders(): readonly ProductFolder[] {
    return this.removed;
  }

  /** The full names products take that they don't have. */
  public newFullNames(): string[] {
    return [
      ...new Set(
        this.all
          .filter((each) => ProductStructurePlan.isRenamed(each))
          .map(({ fullName }) => fullName),
      ),
    ];
  }

  /**
   * Refuses, as `ProductFullNamesClash`, a change leaving two products with
   * one full name. `holders` are the products having any of `newFullNames()`
   * now; one the change renames leaves its name free.
   */
  public assertFullNamesFree(holders: readonly Product[]): void {
    const planned = new Set(
      this.all.map(({ product }) => product.id.asString()),
    );
    const after = [
      ...this.all.map(({ product, fullName }) => ({ product, fullName })),
      ...holders
        .filter(({ id }) => !planned.has(id.asString()))
        .map((product) => ({
          product,
          fullName: product.fullName().asString(),
        })),
    ];
    const taken = new Set(this.newFullNames());
    const count = new Map<string, number>();
    for (const { fullName } of after) {
      count.set(fullName, (count.get(fullName) ?? 0) + 1);
    }
    const clashing = after.filter(
      ({ fullName }) => taken.has(fullName) && (count.get(fullName) ?? 0) > 1,
    );
    if (clashing.length > 0) {
      throw ProductFullNamesClash.of(
        clashing.map(({ product }) => product.fullName().asString()),
      );
    }
  }

  /** Refuses, as `ProductTreeParentFull`, a folder made to hold over 99. */
  public assertFits(): void {
    if (this.full !== null) {
      throw this.full;
    }
  }

  private static isRenamed({ product, fullName }: ProductPlacement): boolean {
    return product.fullName().asString() !== fullName;
  }

  private static ofFamily(
    change: FamilyChange,
    folders: readonly ProductFolder[],
  ): ProductStructurePlan {
    const { after, names, products, added } = change;
    const byId = new Map(folders.map((each) => [each.id.asString(), each]));
    const sorted = products.map(
      (product): SortedProduct => ({
        product,
        trail: ProductStructurePlan.trailOf(product, byId),
        classification: ProductStructurePlan.classificationAfter(
          product,
          added,
        ),
      }),
    );
    const kept = ProductStructurePlan.keptFolders(change, sorted);
    const planned = new PlannedFolders(kept);
    const all = sorted.map((each): ProductPlacement => {
      const { product, trail, classification } = each;
      const path = [
        after.name(),
        ...after
          .branchOf(classification)
          .map((valueId) => TreeNodeName.fromString(names.value(valueId))),
      ];
      const location = planned.pathThrough(
        path.map((name, depth) => ({
          key: ProductStructurePlan.keyOf(
            classification,
            after.treeOrder(),
            depth,
          ),
          name,
        })),
      );
      const automaticName = after.automaticNameOf(classification, names);
      return {
        product,
        previousPath: trail.map((folder) => folder.name().asString()),
        path: path.map((name) => name.asString()),
        fullName: product.fullName().isAutomatic()
          ? automaticName
          : product.fullName().asString(),
        fullCode:
          location?.fullCodeOf(product.code()?.asString() ?? '') ?? null,
        location,
        automaticName,
        addedValue:
          added === undefined
            ? null
            : {
                attributeId: added.attributeId,
                valueId: classification.valueOf(added.attributeId) as string,
              },
      };
    });
    return new ProductStructurePlan(
      all,
      planned.created,
      planned.renamed,
      ProductStructurePlan.notKept(sorted[0].trail[0], kept, folders),
      planned.full,
    );
  }

  /**
   * The folders that stay, by what they stand for: those standing for the
   * same values after the change — only the family's when its attributes
   * change order.
   */
  private static keptFolders(
    { before, after }: FamilyChange,
    sorted: readonly SortedProduct[],
  ): Map<string, ProductFolder> {
    const [previous, next] = [before.treeOrder(), after.treeOrder()];
    const sameOrder =
      ProductStructurePlan.sharedOrder(previous, next) ===
      ProductStructurePlan.sharedOrder(next, previous);
    const existing = new Map<string, ProductFolder>();
    const wanted = new Set<string>();
    for (const { trail, classification } of sorted) {
      for (const [depth, folder] of trail.entries()) {
        if (depth === 0 || sameOrder) {
          existing.set(
            ProductStructurePlan.keyOf(classification, previous, depth),
            folder,
          );
        }
      }
      for (let depth = 0; depth <= next.length; depth++) {
        wanted.add(ProductStructurePlan.keyOf(classification, next, depth));
      }
    }
    return new Map([...existing].filter(([key]) => wanted.has(key)));
  }

  /** The folders from the family's down to the product's. */
  private static trailOf(
    product: Product,
    byId: ReadonlyMap<string, ProductFolder>,
  ): ProductFolder[] {
    const trail: ProductFolder[] = [];
    let id = product.folderId();
    while (id !== null) {
      const folder = byId.get(id.asString());
      if (folder === undefined) {
        throw new Error(`Folder ${id.asString()} is not in the tree given`);
      }
      trail.unshift(folder);
      id = folder.parentId();
    }
    return trail;
  }

  private static classificationAfter(
    product: Product,
    added: AddedValues | undefined,
  ): ProductClassification {
    const classification = product.classification();
    if (classification === null) {
      throw new Error(`Product ${product.id.asString()} has no family`);
    }
    if (added === undefined) {
      return classification;
    }
    const valueId = added.valueByProduct.get(product.id.asString());
    if (valueId === undefined) {
      throw new Error(`Product ${product.id.asString()} is given no value`);
    }
    return classification.with({ attributeId: added.attributeId, valueId });
  }

  /** What a folder stands for: the first `depth` attributes and their values. */
  private static keyOf(
    classification: ProductClassification,
    order: readonly string[],
    depth: number,
  ): string {
    return JSON.stringify(
      order
        .slice(0, depth)
        .map((attributeId) => [
          attributeId,
          classification.valueOf(attributeId),
        ]),
    );
  }

  /** `order` without what `other` lacks, as text to compare. */
  private static sharedOrder(
    order: readonly string[],
    other: readonly string[],
  ): string {
    return JSON.stringify(order.filter((id) => other.includes(id)));
  }

  /** Every folder below the family's that isn't kept, deepest first. */
  private static notKept(
    familyFolder: ProductFolder,
    kept: ReadonlyMap<string, ProductFolder>,
    folders: readonly ProductFolder[],
  ): ProductFolder[] {
    const staying = new Set([...kept.values()].map(({ id }) => id.asString()));
    const below = (parent: ProductFolder): ProductFolder[] =>
      folders
        .filter((each) => each.parentId()?.equals(parent.id) ?? false)
        .flatMap((child) => [...below(child), child]);
    return below(familyFolder).filter(({ id }) => !staying.has(id.asString()));
  }
}
