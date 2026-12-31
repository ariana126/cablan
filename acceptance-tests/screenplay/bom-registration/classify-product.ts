import { Check, d, Interaction, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { PostRequest } from '@serenity-js/rest';
import { Click, Enter, isVisible } from '@serenity-js/web';
import { withTheCorrectionApplied } from '../common/correction-confirmation';
import { isGone } from '../common/is-gone';
import { WaitUntil } from '../common/polling';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ProductProfilePage } from '../ui/product-profile-page';
import { ProductsPage } from '../ui/products-page';
import { sendingAsPrepared, theChoicesStated } from './product-classification';
import { theFamilyNamed } from './product-classification-records';
import { StatedClassification } from './product-details';
import { OpenTheProductProfile } from './product-profile';
import { theNotedProduct } from './product-tree';
import { SaveTheOpenProductFormAsACorrection } from './product-tree-correction';
import {
  ChooseAttributeValue,
  ChooseProductFamily,
  ChooseProductNaming,
  WaitForTheProductFormToBeAnswered,
} from './products-form';

/**
 * A starred product (no family, code «TMP-n») classified in place, from its own page
 * (product-classification.feature; design
 * `docs/superpowers/specs/2026-12-31-classify-starred-product-design.md`). The plain-voiced `When`s
 * drive the «طبقه‌بندی محصول» dialog; every «تلاش …» is `POST products/:id/classification`, since the
 * dialog offers no value the branch doesn't allow.
 */

/** What a step says of the classification: the values in the family's tree order, since each select
 * offers only what the ones before it allow. */
export type ProductClassification = Required<StatedClassification>;

const FillInTheClassificationOf = (
  fullName: string,
  { family, values }: ProductClassification,
  manualName: string | undefined,
): Task =>
  Task.where(
    d`#actor fills in the classification of product "${fullName}"`,
    OpenTheProductProfile(fullName),
    Click.on(ProductProfilePage.classifyButton()),
    WaitUntil(ProductsPage.classifyFormHeading(fullName), isVisible()),
    WaitUntil(ProductsPage.familySelect(), isPresent()),
    ChooseProductFamily(family),
    ...Object.entries(values).map(([attribute, value]) =>
      ChooseAttributeValue(attribute, value),
    ),
    ...(manualName === undefined
      ? // Automatic is what the dialog opens with, so it is left as it is.
        [WaitUntil(ProductsPage.nameField(), isGone())]
      : [
          ChooseProductNaming('manual'),
          Enter.theValue(manualName).into(ProductsPage.nameField()),
        ]),
  );

export const ClassifyProduct = {
  /** «… محصول «…» را (با نام دستی «…») در خانواده «…» با … طبقه بندی می کند» — accepted, so the
   * dialog closes; or, for a product in use, asked to be confirmed, which the next step answers. */
  using: (
    fullName: string,
    classification: ProductClassification,
    manualName?: string,
  ): Task =>
    Task.where(
      d`#actor classifies product "${fullName}" in family "${classification.family}"`,
      FillInTheClassificationOf(fullName, classification, manualName),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
      Check.whether(CorrectionConfirmationDialog.dialog(), isPresent())
        .andIfSo()
        .otherwise(WaitUntil(ProductsPage.submitButton(), isGone())),
    ),

  /** The same, «… و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند» */
  confirmingTheCorrection: (
    fullName: string,
    classification: ProductClassification,
    manualName?: string,
  ): Task =>
    Task.where(
      d`#actor classifies product "${fullName}" in family "${classification.family}", applied to its records`,
      FillInTheClassificationOf(fullName, classification, manualName),
      SaveTheOpenProductFormAsACorrection(),
    ),
};

/**
 * «… تلاش می کند محصول «…» را در خانواده «…» با … طبقه بندی کند» — with exactly the values stated.
 * Sent with the correction already confirmed, which only the System Admin's counts for: unconfirmed,
 * a product in use would be refused to anyone, whatever their role.
 */
export const AttemptToClassifyProduct = (
  fullName: string,
  { family: familyName, values }: ProductClassification,
): Interaction =>
  sendingAsPrepared(
    d`#actor attempts to classify product "${fullName}" in family "${familyName}" with ${values} (via API)`,
    async (admin) => {
      const family = await theFamilyNamed(admin, familyName);
      const chosen = await theChoicesStated(admin, family, values);
      return PostRequest.to(
        `products/${theNotedProduct(fullName).id}/classification`,
      ).with(
        withTheCorrectionApplied({
          familyId: family.id,
          values: chosen.map(({ attributeId, valueId }) => ({
            attributeId,
            valueId,
          })),
          naming: 'automatic',
        }),
      );
    },
  );
