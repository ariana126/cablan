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
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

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
