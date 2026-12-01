import {
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import {
  and,
  containAtLeastOneItemThat,
  Ensure,
  equals,
  isGreaterThan,
  property,
} from '@serenity-js/assertions';
import {
  GetRequest,
  LastResponse,
  PatchRequest,
  Send,
} from '@serenity-js/rest';
import { Click, Enter, isVisible } from '@serenity-js/web';
import { BomsPage } from '../ui/boms-page';
import {
  ChooseMiCode,
  ChooseToEditFromThePreview,
  OpenEditBomForm,
  WaitForTheBomFormToBeAnswered,
} from './bom-form';
import { NewBomDetails, theLastRegisteredBom } from './bom-details';
import { BomSummary, TheBomList, ViewBomList } from './view-bom-list';
import {
  aCorrection,
  editIntentFields,
  ROUTINE_EDIT_REASON,
} from '../common/edit-reason';

type BomFieldChanges = Partial<
  Pick<NewBomDetails, 'orderNumber' | 'trackingNumber' | 'description'>
>;

/**
 * An edit made through the form: any of the three text fields, plus material weights — each named
 * by its material (the form labels a weight field «وزن «{material}» (گرم)», with no component in
 * it), or «یکی از مواد اولیه», the first one the form shows, whichever it is.
 */
export type BomFormEdit = BomFieldChanges & {
  /** Per-metre weights. With `componentName`, the field is found within that component's group
   * (issue #143), which a material present in two components needs. */
  materialWeights?: {
    componentName?: string;
    materialName: string;
    weight: number;
  }[];
  /** Issue #143: typed into «طول نمونه (سانتی‌متر)» as given — `''` clears it. The form rescales
   * the per-metre weights on screen, and those are what it sends. */
  sampleLengthTyped?: string;
  firstMaterialWeight?: number;
  /** Issue #101: another MI code of the same product on the daily BOM's order, chosen in «کد MI»;
   * the form reloads the composition, keeping the weights of matching lines. */
  miCode?: string;
};

const fieldFor = (field: keyof BomFieldChanges) => {
  switch (field) {
    case 'orderNumber':
      return BomsPage.orderNumberField();
    case 'trackingNumber':
      return BomsPage.trackingNumberField();
    case 'description':
      return BomsPage.descriptionField();
    default:
      throw new Error(`No daily BOM field mapped for "${String(field)}".`);
  }
};

const editRequestBody = (changes: BomFieldChanges, reason: string) => {
  const body: Record<string, unknown> = {
    ...editIntentFields(aCorrection(reason)),
  };
  if (changes.orderNumber !== undefined) body.orderNumber = changes.orderNumber;
  if (changes.trackingNumber !== undefined)
    body.trackingNumber = changes.trackingNumber;
  if (changes.description !== undefined) body.description = changes.description;
  return body;
};

/**
 * Writes the reason every edit now needs into the open edit form's «دلیل ویرایش» (issue #73). A
 * step that names no reason gets a routine one (`common/edit-reason.ts`): the edit, not its reason,
 * is what such a scenario is about.
 */
const GiveTheEditReason = (reason: string): Task =>
  Task.where(
    d`#actor gives "${reason}" as the reason for the edit`,
    Enter.theValue(reason).into(BomsPage.editReasonField()),
  );

/** Fills the open edit form with `changes` and the reason, submits it, and waits for the answer. */
const FillInAndSubmitTheEdit = (changes: BomFormEdit, reason: string): Task => {
  const {
    materialWeights = [],
    firstMaterialWeight,
    miCode,
    sampleLengthTyped,
    ...fields
  } = changes;
  return Task.where(
    '#actor fills in and submits the edit',
    ...(miCode !== undefined ? [ChooseMiCode(miCode)] : []),
    ...(Object.keys(fields) as Array<keyof BomFieldChanges>).map((field) =>
      Enter.theValue(fields[field] ?? '').into(fieldFor(field)),
    ),
    ...(sampleLengthTyped !== undefined
      ? [Enter.theValue(sampleLengthTyped).into(BomsPage.sampleLengthField())]
      : []),
    ...materialWeights.map(({ componentName, materialName, weight }) =>
      Enter.theValue(`${weight}`).into(
        componentName === undefined
          ? BomsPage.weightField(materialName)
          : BomsPage.weightFieldIn(componentName, materialName),
      ),
    ),
    ...(firstMaterialWeight !== undefined
      ? [SetWeightOfFirstMaterial(`${firstMaterialWeight}`)]
      : []),
    GiveTheEditReason(reason),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );
};

export const EditBom = {
  /**
   * Edits a daily BOM through the real "edit daily BOM" form — the UI door this feature's
   * top-level "ویرایش می کند" scenario, every "قانون" example driven by نیکروش, and
   * daily-bom-edit-details.feature's «… از لیست آنالیز های روزانه با دلیل …» drive. Locates the
   * form by the daily BOM's *current* order number, since that's what the rendered list still
   * shows until the edit succeeds (unless the edit itself changes the order number). Mirrors
   * `screenplay/bom-registration/edit-standard-bom.ts#EditStandardBom.using`.
   */
  using: (
    currentOrderNumber: string,
    changes: BomFormEdit,
    reason: string = ROUTINE_EDIT_REASON,
  ): Task =>
    Task.where(
      d`#actor edits the daily BOM "${currentOrderNumber}" because "${reason}"`,
      OpenEditBomForm(currentOrderNumber),
      FillInAndSubmitTheEdit(changes, reason),
    ),

  /**
   * «{actor} از پیش نمایش آن آنالیز روزانه را ویرایش می کند» — the same edit, reached through the
   * preview's «ویرایش» rather than the list's row menu. Expects the preview to be open.
   */
  fromThePreview: (
    changes: BomFormEdit,
    reason: string = ROUTINE_EDIT_REASON,
  ): Task =>
    Task.where(
      d`#actor edits the daily BOM from its preview because "${reason}"`,
      ChooseToEditFromThePreview(),
      FillInAndSubmitTheEdit(changes, reason),
    ),

  /** The API door — used for the access-denied "تلاش می کند" rule and the audit log's background.
   * Always a correction from the daily BOM list, with a routine reason unless one is given. */
  viaApiUsing: (
    id: string,
    changes: BomFieldChanges,
    reason: string = ROUTINE_EDIT_REASON,
  ): Task =>
    Task.where(
      d`#actor edits daily BOM ${id} (via API)`,
      Send.a(
        PatchRequest.to(`boms/${id}`).with(editRequestBody(changes, reason)),
      ),
    ),
};

/**
 * Through the UI, assert what the visitor sees. Used for both this feature's generic
 * "اطلاعات ویرایش شده در سیستم ثبت شده باشد" (order number changed — the main "ویرایش می کند"
 * scenario) and its own "آنالیز روزانه ویرایش شده باشد" (description cleared — a rule with no
 * visible distinguishing value), so this checks the daily BOM's row is still present under
 * whichever order number is now current — the changed one if `changes.orderNumber` was given,
 * the unchanged one otherwise, which also proves the form closed without error.
 *
 * An edit of «یکی از مواد اولیه»'s weight (daily-bom-edit-details.feature's preview example) has no
 * visible distinguishing value in the list either, so it is also read back from `GET boms`: the
 * first material holds the weight typed.
 */
export const EnsureBomWasEditedWith = (changes: BomFormEdit): Task => {
  const target = theLastRegisteredBom();
  const orderNumber = changes.orderNumber ?? target.orderNumber;
  return Task.where(
    d`#actor ensures the daily BOM was edited (now under order number "${orderNumber}")`,
    WaitUntil(BomsPage.bomNamed(orderNumber), isVisible()),
    ...(changes.firstMaterialWeight !== undefined
      ? [
          ViewBomList(),
          Ensure.that(
            FirstMaterialWeightOf(target.id),
            equals<number | undefined>(changes.firstMaterialWeight),
          ),
        ]
      : []),
  );
};

/** The weight of the first material of the daily BOM with this id, as the last `ViewBomList()`
 * reported it. */
const FirstMaterialWeightOf = (
  id: string,
): QuestionAdapter<number | undefined> =>
  Question.about(
    `the weight of the first material of daily BOM ${id}`,
    async (actor) =>
      (await actor.answer(TheBomList())).find((bom) => bom.id === id)
        ?.components[0]?.materials[0]?.weight,
  );

/**
 * «آنالیز روزانه با شماره سفارش «…» در سیستم ثبت شده باشد» — reads `bom` back from `GET boms` by
 * its id and checks it now holds `expected`: the value the system should have kept, which after an
 * edit typed with Persian digits is the Latin-digit form, not the one typed.
 */
export const EnsureBomIsStoredWith = (
  bom: { id: string },
  expected: BomFieldChanges,
): Task =>
  Task.where(
    d`#actor ensures daily BOM ${bom.id} is stored with ${JSON.stringify(expected)}`,
    ViewBomList(),
    Ensure.that(
      StoredFieldsOf(bom.id, Object.keys(expected) as BomField[]),
      equals(expected),
    ),
  );

type BomField = keyof BomFieldChanges;

/** The given fields of the daily BOM with this id, as the last `ViewBomList()` reported them. */
const StoredFieldsOf = (
  id: string,
  fields: BomField[],
): QuestionAdapter<BomFieldChanges> =>
  Question.about(
    `the stored ${fields.join(', ')} of daily BOM ${id}`,
    async (actor) => {
      const stored = (await actor.answer(TheBomList())).find(
        (bom) => bom.id === id,
      );
      if (!stored) {
        throw new Error(`No daily BOM with id ${id} is stored.`);
      }
      return Object.fromEntries(fields.map((field) => [field, stored[field]]));
    },
  );

/**
 * Door-agnostic on purpose, mirroring
 * `screenplay/bom-registration/edit-standard-bom.ts#EnsureStandardBomWasNotEdited`: this feature's
 * "آنالیز روزانه ویرایش نشده باشد" step follows an API-driven attempt (access-denied) as well as
 * UI-driven ones (missing order/tracking number, invalid material weight), so rather than reading
 * `LastResponse` it re-queries the system and checks the one fact that matters regardless of door —
 * the daily BOM `theLastRegisteredBom()` names is still exactly as it was.
 */
export const EnsureBomWasNotEdited = (): Task => {
  const target = theLastRegisteredBom();
  return Task.where(
    d`#actor ensures daily BOM "${target.orderNumber}" was not edited`,
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        ViewBomList(),
        Ensure.that(
          TheBomList(),
          containAtLeastOneItemThat(
            and(
              property('id', equals(target.id)),
              property('orderNumber', equals(target.orderNumber)),
            ),
          ),
        ),
      ),
  );
};

/** The "{actor} شماره شفارش آن را پاک می کند" step. */
export const AttemptToClearOrderNumber = (currentOrderNumber: string): Task =>
  Task.where(
    d`#actor attempts to clear the order number of "${currentOrderNumber}"`,
    OpenEditBomForm(currentOrderNumber),
    Enter.theValue('').into(BomsPage.orderNumberField()),
    GiveTheEditReason(ROUTINE_EDIT_REASON),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

/** The "{actor} شماره ردیابی آن را پاک می کند" step. */
export const AttemptToClearTrackingNumber = (
  currentOrderNumber: string,
): Task =>
  Task.where(
    d`#actor attempts to clear the tracking number of "${currentOrderNumber}"`,
    OpenEditBomForm(currentOrderNumber),
    Enter.theValue('').into(BomsPage.trackingNumberField()),
    GiveTheEditReason(ROUTINE_EDIT_REASON),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

/** The "{actor} توضیحیات آن را پاک می کند" step. Unlike the other three fields, this one succeeds. */
export const AttemptToClearDescription = (currentOrderNumber: string): Task =>
  Task.where(
    d`#actor clears the description of "${currentOrderNumber}"`,
    OpenEditBomForm(currentOrderNumber),
    Enter.theValue('').into(BomsPage.descriptionField()),
    GiveTheEditReason(ROUTINE_EDIT_REASON),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

/**
 * Reaches one specific, already-cloned material's weight field on the currently-open edit form —
 * the first material of the first component, positionally, since neither "پاک کردن وزن برای مواد
 * اولیه" nor "صفر وزن برای مواد اولیه" cares *which* material, only that changing *one* of them is
 * enough to invalidate the whole daily BOM. Re-fetches `GET /boms` to learn that material's name,
 * the one thing `BomsPage.weightField(materialName)` needs — mirroring
 * `register-bom.ts#ForEachClonedMaterialWeightField`'s own reasoning for doing the same lookup.
 */
const SetWeightOfFirstMaterial = (value: string): Interaction =>
  Interaction.where(
    `#actor sets the weight of the first cloned material to "${value}"`,
    async (actor) => {
      const target = theLastRegisteredBom();
      await Send.a(GetRequest.to('boms')).performAs(actor);
      const boms = await actor.answer(LastResponse.body<BomSummary[]>());
      const found = boms.find((bom) => bom.id === target.id);
      if (!found) {
        throw new Error(
          `Daily BOM "${target.orderNumber}" (${target.id}) was not found while reaching its ` +
            'first cloned material weight field.',
        );
      }
      const firstMaterial = found.components[0]?.materials[0];
      if (!firstMaterial) {
        throw new Error(
          `Daily BOM "${target.orderNumber}" (${target.id}) has no material to set the weight ` +
            'of.',
        );
      }
      const weightField = await actor.answer(
        BomsPage.weightField(firstMaterial.name),
      );
      await weightField.enterValue(value);
    },
  );

export const AttemptToClearWeightOfOneMaterial = {
  /** The "{actor} وزن یکی از مواد اولیه آن را پاک می کند" step — from the list's row menu. */
  using: (currentOrderNumber: string): Task =>
    Task.where(
      d`#actor attempts to clear the weight of one material of "${currentOrderNumber}"`,
      OpenEditBomForm(currentOrderNumber),
      SetWeightOfFirstMaterial(''),
      GiveTheEditReason(ROUTINE_EDIT_REASON),
      Click.on(BomsPage.submitButton()),
      WaitForTheBomFormToBeAnswered(),
    ),

  /** "{actor} از پیش نمایش وزن یکی از مواد اولیه آن را پاک می کند" — the same attempt, reached
   * through the preview's «ویرایش». Expects the preview to be open. */
  fromThePreview: (): Task =>
    Task.where(
      '#actor attempts to clear the weight of one material from the daily BOM preview',
      ChooseToEditFromThePreview(),
      SetWeightOfFirstMaterial(''),
      GiveTheEditReason(ROUTINE_EDIT_REASON),
      Click.on(BomsPage.submitButton()),
      WaitForTheBomFormToBeAnswered(),
    ),
};

/** The "{actor} وزن یکی از مواد اولیه آن را صفر می کند" step. */
export const AttemptToZeroWeightOfOneMaterial = (
  currentOrderNumber: string,
): Task =>
  Task.where(
    d`#actor attempts to zero the weight of one material of "${currentOrderNumber}"`,
    OpenEditBomForm(currentOrderNumber),
    SetWeightOfFirstMaterial('0'),
    GiveTheEditReason(ROUTINE_EDIT_REASON),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );
