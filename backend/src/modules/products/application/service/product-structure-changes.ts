import {
  ApplyToRelatedRecords,
  groupedByKind,
  RecordDependencies,
  RecordHasDependents,
  RecordReference,
} from '@framework/application';
import { Role } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import {
  AffectedProduct,
  ProductClassificationChangeUnconfirmed,
} from '@products/application/exceptions';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import {
  FamilyChange,
  ProductPlacement,
  ProductStructurePlan,
} from '@products/domain/service/product-structure-plan';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { dependentsThroughProducts } from './dependents-through-products';

/** A change of the classification, and who asks for it. */
export interface StructureChange {
  /** The family or value changed: what a refusal says is in use. */
  readonly record: RecordReference;
  /** Every family it touches, with its products. */
  readonly families: readonly FamilyChange[];
  readonly editorRole: Role | null;
  readonly confirmed: boolean;
  /** Refuses the name the change gives the record itself, when another has it. */
  readonly assertOwnNameFree?: () => void | Promise<void>;
}

/**
 * The one way a change of the classification reaches products (issue #149,
 * design rule 4): planned whole first (`ProductStructurePlan`), then refused
 * or applied whole. Refused, in this order, when
 *
 * 1. a product it alters is in use and the caller isn't the System Admin —
 *    confirming it grants nobody else anything;
 * 2. two products would have one full name;
 * 3. the changed record's own name is taken;
 * 4. a folder would hold over 99;
 * 5. it alters a product and wasn't confirmed.
 *
 * Applied, each product in use takes it as the System Admin's correction
 * (issue #110), carried into every snapshot. Call it inside the handler's
 * unit of work, under the exclusive structure lock, with nothing changed
 * before: `save` is where the handler changes and saves its own records.
 */
@Injectable()
export class ProductStructureChanges {
  constructor(
    private readonly products: ProductRepository,
    private readonly folders: ProductFolderRepository,
    private readonly recordDependencies: RecordDependencies,
  ) {}

  async carryOut(
    change: StructureChange,
    save: () => Promise<void>,
  ): Promise<void> {
    const plan = ProductStructurePlan.of(
      change.families,
      await this.folders.list(),
    );
    const affected = plan.affected();
    // Before asking whether one is in use: an MI registered meanwhile either
    // commits first or waits.
    await this.products.lockForEdit(affected.map(({ product }) => product.id));
    await this.assertMayAlter(affected, change);
    plan.assertFullNamesFree(
      await this.products.withFullNames(plan.newFullNames()),
    );
    await change.assertOwnNameFree?.();
    plan.assertFits();
    await this.assertConfirmed(affected, change);

    // New folders first and old ones last: products move in between.
    for (const folder of plan.createdFolders()) {
      await this.folders.save(folder);
    }
    for (const { folder, name } of plan.renamedFolders()) {
      folder.rename(name);
      await this.folders.save(folder);
    }
    await save();
    const altered = new Set(affected);
    for (const placement of plan.placements()) {
      await this.place(placement, altered.has(placement), change);
    }
    for (const folder of plan.removedFolders()) {
      await this.folders.delete(folder);
    }
  }

  private async assertMayAlter(
    affected: readonly ProductPlacement[],
    { record, editorRole }: StructureChange,
  ): Promise<void> {
    if (editorRole === Role.SystemAdmin) {
      return;
    }
    const dependents = await dependentsThroughProducts(
      affected.map(({ product }) => product),
      this.recordDependencies,
    );
    if (dependents.length > 0) {
      throw RecordHasDependents.of(record, groupedByKind(dependents));
    }
  }

  private async assertConfirmed(
    affected: readonly ProductPlacement[],
    { confirmed }: StructureChange,
  ): Promise<void> {
    if (confirmed || affected.length === 0) {
      return;
    }
    const products: AffectedProduct[] = [];
    for (const placement of affected) {
      const { product, previousPath, path, fullName, fullCode } = placement;
      const id = product.id.asString();
      const dependents = await this.recordDependencies.dependentsOf({
        type: 'Product',
        id,
      });
      products.push({
        id,
        fullName: product.fullName().asString(),
        newFullName: fullName,
        fullCode: product.fullCode() ?? '',
        newFullCode: fullCode ?? '',
        path: previousPath,
        newPath: path,
        inUse: dependents.length > 0,
      });
    }
    throw ProductClassificationChangeUnconfirmed.of(products);
  }

  private async place(
    {
      product,
      location,
      automaticName,
      addedValue,
      fullName,
      fullCode,
    }: ProductPlacement,
    isAltered: boolean,
    { editorRole, confirmed }: StructureChange,
  ): Promise<void> {
    const write = async () => {
      if (addedValue !== null) {
        product.classifyBy(addedValue);
      }
      // Never `null` here: `assertFits()` refused a plan with no place for one.
      product.follow(location as TreePath, automaticName);
      await this.products.save(product);
    };
    if (!isAltered) {
      // Nothing another record could have copied changes.
      await write();
      return;
    }
    await this.recordDependencies.editRecordInUse(
      { type: 'Product', id: product.id.asString() },
      {
        applyToRelatedRecords: ApplyToRelatedRecords.askedBy(
          editorRole,
          confirmed,
        ),
        changesOnlyCorrectableFields: true,
        before: {
          name: product.fullName().asString(),
          code: product.fullCode() ?? undefined,
        },
        after: { name: fullName, code: fullCode ?? undefined },
      },
      write,
    );
  }
}
