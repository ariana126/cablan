import { DataTable } from '@cucumber/cucumber';
import { actorCalled } from '@serenity-js/core';
import {
  freshMaterialInComponent,
  freshProductDetails,
  RegisteredProduct,
  theLastRegisteredProduct,
} from '../bom-registration/product-details';
import { RegisterProductAndRememberIt } from '../bom-registration/register-product';
import { RegisterStandardBomAndRememberIt } from '../bom-registration/register-standard-bom';
import { NewComponentInStandardBom } from '../bom-registration/standard-bom-details';
import { LogInAsPersona } from '../common/personas';

/**
 * Test-data setup for `reporting-standard-bom.feature`'s own background — "اینکه آنالیز های استاندارد زیر
 * با اجزا و مواد اولیه شان در سیستم ثبت شده باشند".
 *
 * Mirrors `bom-report-fixtures.ts` for the daily BOM feature, but stops at three tiers (product, MI,
 * standard BOM) instead of three — there are no daily BOMs in this feature, only the registered standard BOMs
 * themselves. Products are unique by name (`registring-product.feature`'s own rule), so a name already
 * seen by an earlier group is the SAME product, registered once with the union of that product's
 * components across all groups that share it.
 *
 * Standard BOM registration requires SystemAdmin or Management role — so the fixture runs as یاشار
 * (the admin persona seeded in the test DB).
 */

interface BackgroundBomGroup {
  miCode: string;
  productName: string;
  standardLength: string;
  active: string;
  description: string;
  components: Array<{
    name: string;
    materials: Array<{ name: string; weight: number }>;
  }>;
}

const MI_CODE = 'کد MI';
const PRODUCT_NAME = 'نام محصول';
const STANDARD_LENGTH = 'متراژ استاندارد';
const ACTIVE = 'فعال';
const DESCRIPTION = 'توضیحات';
const COMPONENT_NAME = 'نام جز';
const MATERIAL_NAME = 'نام مواد اولیه';
const WEIGHT = 'وزن مواد اولیه';

/** Groups the background table's rows by MI code — every row sharing one MI code is one more
 * component/material line of that same standard BOM (same product, same standard BOM identity)
 *
 * Components and materials are kept in the table's row order (first appearance), and that order
 * is load-bearing: it is the order the standard BOM is registered with, i.e. the standard BOM's
 * definition order, which the "هر آنالیز استاندارد یک ردیف" export must follow column by column. */
const groupBackgroundRows = (table: DataTable): BackgroundBomGroup[] => {
  const groupsByMiCode = new Map<string, BackgroundBomGroup>();
  const orderOfAppearance: string[] = [];

  for (const row of table.hashes()) {
    const miCode = row[MI_CODE];
    let group = groupsByMiCode.get(miCode);
    if (!group) {
      const description = row[DESCRIPTION];
      group = {
        miCode,
        productName: row[PRODUCT_NAME],
        standardLength: row[STANDARD_LENGTH],
        active: row[ACTIVE],
        description: description === '-' ? '' : description,
        components: [],
      };
      groupsByMiCode.set(miCode, group);
      orderOfAppearance.push(miCode);
    }

    const componentName = row[COMPONENT_NAME];
    let component = group.components.find((c) => c.name === componentName);
    if (!component) {
      component = { name: componentName, materials: [] };
      group.components.push(component);
    }
    component.materials.push({
      name: row[MATERIAL_NAME],
      weight: Number(row[WEIGHT]),
    });
  }

  return orderOfAppearance.map((miCode) => groupsByMiCode.get(miCode)!);
};

type ComponentUnion = { name: string; materials: string[] };

/** Computes the union of every group that shares one product name — every distinct component and
 * material that product needs to carry so any group referencing it can select its own subset. */
const unionComponentsByProductName = (
  groups: BackgroundBomGroup[],
): Map<string, ComponentUnion[]> => {
  const unions = new Map<string, ComponentUnion[]>();
  for (const group of groups) {
    let union = unions.get(group.productName);
    if (!union) {
      union = [];
      unions.set(group.productName, union);
    }
    for (const component of group.components) {
      let unionComponent = union.find((c) => c.name === component.name);
      if (!unionComponent) {
        unionComponent = { name: component.name, materials: [] };
        union.push(unionComponent);
      }
      for (const material of component.materials) {
        if (!unionComponent.materials.includes(material.name)) {
          unionComponent.materials.push(material.name);
        }
      }
    }
  }
  return unions;
};

/** The group's own lines, in the table's order, each with the table's standard weight — picked
 * out of the product's recipe the standard BOM registration drafts from. */
const theGroupsLinesWithItsWeights =
  (group: BackgroundBomGroup) =>
  (composition: NewComponentInStandardBom[]): NewComponentInStandardBom[] =>
    group.components.map((groupComponent) => {
      const component = composition.find(
        (c) => c.componentName === groupComponent.name,
      );
      if (!component) {
        throw new Error(
          `Component "${groupComponent.name}" is not in the recipe of "${group.productName}".`,
        );
      }
      return {
        ...component,
        materials: groupComponent.materials.map((groupMaterial) => {
          const material = component.materials.find(
            (m) => m.materialName === groupMaterial.name,
          );
          if (!material) {
            throw new Error(
              `Material "${groupMaterial.name}" of "${groupComponent.name}" is not in the recipe of "${group.productName}".`,
            );
          }
          return { ...material, weightInGrams: groupMaterial.weight };
        }),
      };
    });

/** Converts the table's "بله"/"خیر" active string to a boolean. */
const parseActive = (value: string): boolean => {
  if (value === 'بله') return true;
  if (value === 'خیر') return false;
  throw new Error(`Unknown active value: "${value}"`);
};

/** Tracks every MI code the background has registered, in registration order. */
let backgroundMiCodes: string[] = [];

export const theBackgroundMiCodes = (): string[] => backgroundMiCodes;

/**
 * Registers every standard BOM the background table describes — product (once per distinct name), then
 * the standard BOM itself, per group — and remembers their MI codes
 * (`theBackgroundMiCodes`). Runs as a SystemAdmin/Management user (یاشار).
 */
export const registerStandardBomReportFixtures = async (
  table: DataTable,
): Promise<void> => {
  const groups = groupBackgroundRows(table);
  const componentUnionsByProductName = unionComponentsByProductName(groups);
  const productsByName = new Map<string, RegisteredProduct>();
  const miCodes: string[] = [];

  // All operations run as یاشار (the admin persona), who must be seeded in the test DB.
  const admin = actorCalled('یاشار');
  await admin.attemptsTo(LogInAsPersona('یاشار'));

  for (const group of groups) {
    // The product once per distinct name, carrying the union of its groups' compositions as the
    // recipe its MIs are drawn from (products themselves have no composition since the MI).
    let product = productsByName.get(group.productName);
    if (!product) {
      await admin.attemptsTo(
        RegisterProductAndRememberIt(
          freshProductDetails({
            name: group.productName,
            components: componentUnionsByProductName
              .get(group.productName)!
              .map((component) => ({
                name: component.name,
                materials: component.materials.map((m) =>
                  freshMaterialInComponent({ name: m }),
                ),
              })),
          }),
        ),
      );
      product = theLastRegisteredProduct();
      productsByName.set(group.productName, product);
    }

    // The group's MI (its own lines, in the table's order, with its standard length) and its
    // standard BOM with the table's weights, description and «فعال».
    await admin.attemptsTo(
      RegisterStandardBomAndRememberIt(
        product,
        {
          miCode: group.miCode,
          standardLength: group.standardLength,
          active: parseActive(group.active),
          ...(group.description !== ''
            ? { description: group.description }
            : {}),
        },
        theGroupsLinesWithItsWeights(group),
      ),
    );

    miCodes.push(group.miCode);
  }

  backgroundMiCodes = miCodes;
};
