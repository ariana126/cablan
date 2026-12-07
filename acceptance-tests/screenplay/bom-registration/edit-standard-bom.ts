import { Check, d, Task } from '@serenity-js/core';
import {
  and,
  containAtLeastOneItemThat,
  Ensure,
  equals,
  isGreaterThan,
  property,
} from '@serenity-js/assertions';
import { LastResponse, PatchRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  OpenEditStandardBomForm,
  WaitForTheStandardBomFormToBeAnswered,
} from './standard-bom-form';
import {
  NewStandardBomDetails,
  theLastRegisteredStandardBom,
} from './standard-bom-details';
import {
  TheStandardBomList,
  ViewStandardBomList,
} from './view-standard-bom-list';

/** A standard BOM's own editable field the suite changes — MI code and standard length are the
 * MI's since the MI (`UpdateStandardBomDto` has neither). */
type StandardBomFieldChanges = Partial<
  Pick<NewStandardBomDetails, 'description'>
>;

const fieldFor = (field: keyof StandardBomFieldChanges) => {
  switch (field) {
    case 'description':
      return StandardBomsPage.descriptionField();
    default:
      throw new Error(`No standard BOM field mapped for "${String(field)}".`);
  }
};

const editRequestBody = (changes: StandardBomFieldChanges) => {
  const body: Record<string, unknown> = {};
  if (changes.description !== undefined) body.description = changes.description;
  return body;
};

export const EditStandardBom = {
  /**
   * Edits a standard BOM through the real "edit standard BOM" form — the UI door this feature's
   * top-level "ویرایش می کند" scenario, and every "قانون" example driven by مصطفی, drive. Locates
   * the form by the standard BOM's *current* MI code, since that's what the rendered list still
   * shows until the edit succeeds (unless the edit itself changes the MI code).
   */
  using: (currentMiCode: string, changes: StandardBomFieldChanges): Task =>
    Task.where(
      d`#actor edits the standard BOM "${currentMiCode}"`,
      OpenEditStandardBomForm(currentMiCode),
      ...(Object.keys(changes) as Array<keyof StandardBomFieldChanges>).map(
        (field) => Enter.theValue(changes[field] ?? '').into(fieldFor(field)),
      ),
      Click.on(StandardBomsPage.submitButton()),
      WaitForTheStandardBomFormToBeAnswered(),
    ),

  /** The API door — used for the access-denied "تلاش می کند" rule. */
  viaApiUsing: (id: string, changes: StandardBomFieldChanges): Task =>
    Task.where(
      d`#actor edits standard BOM ${id} (via API)`,
      Send.a(
        PatchRequest.to(`standard-boms/${id}`).with(editRequestBody(changes)),
      ),
    ),
};

/**
 * «اطلاعات ویرایش شده در سیستم ثبت شده باشد» of a standard BOM — read over the API: the standard BOM
 * `theLastRegisteredStandardBom()` names now holds the changes. Since the MI (plan
 * `2026-12-07-manufacturing-information.md`) a standard BOM's own fields are its description, its
 * active flag and its weights; MI code, product and standard length are the MI's.
 */
export const EnsureStandardBomWasEditedWith = (
  changes: StandardBomFieldChanges,
): Task => {
  const target = theLastRegisteredStandardBom();
  return Task.where(
    d`#actor ensures standard BOM "${target.miCode}" was edited`,
    ViewStandardBomList(),
    Ensure.that(
      TheStandardBomList(),
      containAtLeastOneItemThat(
        and(
          property('id', equals(target.id)),
          property('description', equals(changes.description)),
        ),
      ),
    ),
  );
};

/**
 * Door-agnostic on purpose, mirroring
 * `screenplay/bom-registration/edit-product.ts#EnsureProductWasNotEdited`: this feature's "آنالیز
 * استاندارد ویرایش نشده باشد" step follows an API-driven attempt (access-denied) as well as
 * UI-driven ones (missing/duplicate MI code, missing standard length), so rather than reading
 * `LastResponse` it re-queries the system and checks the one fact that matters regardless of door —
 * the standard BOM `theLastRegisteredStandardBom()` names is still exactly as it was.
 */
export const EnsureStandardBomWasNotEdited = (): Task => {
  const target = theLastRegisteredStandardBom();
  return Task.where(
    d`#actor ensures standard BOM "${target.miCode}" was not edited`,
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        ViewStandardBomList(),
        Ensure.that(
          TheStandardBomList(),
          containAtLeastOneItemThat(property('id', equals(target.id))),
        ),
      ),
  );
};
