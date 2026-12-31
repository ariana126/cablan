import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import {
  ProductAttributeNameTaken,
  ProductAttributeNotFound,
  ProductFamilyNameTaken,
  ProductFamilyNotFound,
} from '@products/application/exceptions';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';
import { ClassificationNames } from '@products/domain/value/classification-names';
import {
  ChosenValue,
  ProductClassification,
} from '@products/domain/value/product-classification.vo';
import { ProductFullName } from '@products/domain/value/product-full-name.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

/** What a product of a family is by the values chosen for it, not saved yet. */
export interface ClassifiedProduct {
  readonly classification: ProductClassification;
  readonly fullName: ProductFullName;
  /** The folders it belongs in, from the root down: its family's, then a value's each. */
  readonly folderNames: readonly TreeNodeName[];
}

/** The families and attributes products are classified by, as handlers ask for them. */
@Injectable()
export class ProductClassifications {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly families: ProductFamilyRepository,
  ) {}

  /** The family with this id, or `ProductFamilyNotFound`. */
  async familyWithId(familyId: Identity): Promise<ProductFamily> {
    const family = await this.families.find(familyId);
    if (family === null) {
      throw ProductFamilyNotFound.withId(familyId.asString());
    }
    return family;
  }

  /** The attribute with this id, or `ProductAttributeNotFound`. */
  async attributeWithId(attributeId: Identity): Promise<ProductAttribute> {
    const attribute = await this.attributes.find(attributeId);
    if (attribute === null) {
      throw ProductAttributeNotFound.withId(attributeId.asString());
    }
    return attribute;
  }

  /** Refuses, as `ProductAttributeNotFound`, an attribute the family lacks. */
  assertHasAttribute(family: ProductFamily, attributeId: Identity): void {
    if (!family.definition().hasAttribute(attributeId.asString())) {
      throw ProductAttributeNotFound.withId(attributeId.asString());
    }
  }

  allFamilies(): Promise<ProductFamily[]> {
    return this.families.list();
  }

  async familiesWith(attributeId: Identity): Promise<ProductFamily[]> {
    const families = await this.families.list();
    return families.filter((family) =>
      family.definition().hasAttribute(attributeId.asString()),
    );
  }

  /** What every attribute and value is called now. */
  async names(): Promise<ClassificationNames> {
    const attributes = await this.attributes.list();
    return ClassificationNames.of(attributes.map((each) => each.asNamed()));
  }

  /**
   * What `values` of the family `familyId` make a product, whether it is
   * registered with them or, having no family, given them: the one place that
   * refuses a missing or disallowed value, or a name that does not fit
   * `naming`. Whether the full name is free is the caller's to ask.
   */
  async classifiedProduct(
    familyId: Identity,
    values: readonly ChosenValue[],
    naming: ProductNaming,
    name: ProductName | undefined,
  ): Promise<ClassifiedProduct> {
    const family = await this.familyWithId(familyId);
    const names = await this.names();
    const definition = family.definition();
    const classification = ProductClassification.of(family.id, values);
    definition.assertAllows(classification, names);
    return {
      classification,
      fullName: ProductFullName.chosen(naming, name, () =>
        definition.automaticNameOf(classification, names),
      ),
      folderNames: [
        definition.name(),
        ...definition
          .branchOf(classification)
          .map((valueId) => TreeNodeName.fromString(names.value(valueId))),
      ],
    };
  }

  /** Refuses a name another family has — other than `familyId`, given one. */
  async assertFamilyNameFree(
    name: TreeNodeName,
    familyId?: Identity,
  ): Promise<void> {
    const holder = await this.families.findByName(name.asString());
    if (holder !== null && holder.id.asString() !== familyId?.asString()) {
      throw ProductFamilyNameTaken.of(name.asString());
    }
  }

  /** Refuses a name another attribute has — other than `attributeId`, given one. */
  async assertAttributeNameFree(
    name: TreeNodeName,
    attributeId?: Identity,
  ): Promise<void> {
    const holder = await this.attributes.findByName(name.asString());
    if (holder !== null && holder.id.asString() !== attributeId?.asString()) {
      throw ProductAttributeNameTaken.of(name.asString());
    }
  }
}
