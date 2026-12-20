import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';

import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import {
  FieldProblem,
  MissingStandardWeightProblem,
  PROBLEM,
  toProblemDetails,
} from '../../core/http/problem-details';
import { recordHasDependentsMessage } from '../../core/http/record-has-dependents';
import { MiFormModel } from './mi-form-model';

const FORBIDDEN = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const GENERIC_MESSAGE = 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.';
const NO_COMPONENTS = 'هر روش تولید باید حداقل یک جز داشته باشد.';
const NO_MATERIALS = 'هر جز باید حداقل یک مواد اولیه داشته باشد.';
const COMPOSITION_CHANGED =
  'ترکیب این روش تولید با آنچه فرم نشان می‌دهد یکی نیست. فرم را ببندید و دوباره باز کنید.';

export const MI_CODE_REQUIRED = 'کد MI را وارد کنید.';
export const STANDARD_LENGTH_REFUSED = 'متراژ استاندارد را به صورت عددی بزرگ‌تر از صفر وارد کنید.';
export const PRODUCT_REQUIRED = 'محصول را انتخاب کنید.';

/**
 * The two composition invariants an MI never violates — at least one component, each with at least
 * one material. Used in the form's schema so the one root banner follows the rows as they change.
 * `nameOf` words a component by its catalog id.
 */
export function validateMiComposition(
  model: MiFormModel,
  nameOf: (componentId: string) => string,
): ValidationError | undefined {
  if (model.components.length === 0) {
    return { kind: 'noComponents', message: NO_COMPONENTS };
  }
  const empty = model.components.find((component) => component.materials.length === 0);
  if (empty !== undefined) {
    return {
      kind: 'noMaterials',
      message: `${NO_MATERIALS} جز «${nameOf(empty.componentId)}» هیچ مواد اولیه‌ای ندارد.`,
    };
  }
  return undefined;
}

/**
 * Whatever registering or editing an MI threw, as the errors `submit()` applies. Branches on `type`,
 * never `detail`; every word is written here in Persian.
 */
export function mapMiFormError(
  error: unknown,
  form: FieldTree<MiFormModel>,
): readonly ValidationError.WithOptionalFieldTree[] {
  // The contract's 403 has no `type`; a role changed mid-session.
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return [rootError(FORBIDDEN)];
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return [rootError(UNREACHABLE)];
  }

  // An MI in use (issue #94): a standard BOM, an order or a daily BOM refers to it.
  const usedElsewhere = recordHasDependentsMessage(error, 'edit');
  if (usedElsewhere !== undefined) {
    return [rootError(usedElsewhere)];
  }

  switch (problem.type) {
    case PROBLEM.validationError:
      return (problem.errors ?? []).map((fieldError) => toFieldError(fieldError, form));
    case PROBLEM.miCodeAlreadyExists:
      return [
        {
          fieldTree: form.miCode,
          kind: 'server',
          message: 'این کد MI قبلاً برای روش تولید دیگری ثبت شده است.',
        },
      ];
    case PROBLEM.manufacturingInstructionProductNotFound:
      return [rootError('این محصول دیگر وجود ندارد. فرم را ببندید و دوباره باز کنید.')];
    case PROBLEM.manufacturingInstructionMustHaveAtLeastOneComponent:
      return [rootError(NO_COMPONENTS)];
    case PROBLEM.manufacturingInstructionComponentMustHaveAtLeastOneMaterial:
      return [rootError(NO_MATERIALS)];
    // The pickers offer only registered records, but the lists are a snapshot taken when the form
    // opened: one deleted meanwhile is refused here.
    case PROBLEM.manufacturingInstructionComponentNotFound:
      return [rootError('یکی از اجزای انتخاب‌شده دیگر ثبت نیست. فرم را ببندید و دوباره باز کنید.')];
    case PROBLEM.manufacturingInstructionMaterialNotFound:
      return [
        rootError('یکی از مواد اولیهٔ انتخاب‌شده دیگر ثبت نیست. فرم را ببندید و دوباره باز کنید.'),
      ];
    case PROBLEM.miCompositionDuplicateEntry:
      return [
        rootError(
          problem.materialName !== undefined
            ? `مواد اولیه «${problem.materialName}» نمی‌تواند دو بار در جز «${problem.componentName ?? ''}» باشد.`
            : `جز «${problem.componentName ?? ''}» نمی‌تواند دو بار در روش تولید باشد.`,
        ),
      ];
    // Each row carries only the id it opened with, so neither is reachable unless the MI changed
    // under the form.
    case PROBLEM.miCompositionEntryClaimedTwice:
    case PROBLEM.manufacturingInstructionCompositionEntryNotFound:
      return [rootError(COMPOSITION_CHANGED)];
    // Issue #136: the weights dialog refuses an empty weight first, so a missing one means the MI's
    // standard BOMs changed between asking and sending.
    case PROBLEM.standardWeightRequired:
      return [rootError(standardWeightRequiredMessage(problem.missing ?? []))];
    case PROBLEM.entityNotFound:
      return [rootError('این روش تولید دیگر وجود ندارد. فهرست را تازه‌سازی کنید.')];
  }
  return [rootError(GENERIC_MESSAGE)];
}

/** «… برای آنالیز استاندارد «۱۴۰۵/۰۹/۱۰ ۱۱:۳۰» وارد نشده است.» — each standard BOM once, named by
 * when it was registered, as the weights dialog names it. */
function standardWeightRequiredMessage(missing: readonly MissingStandardWeightProblem[]): string {
  const registered = [
    ...new Set(
      missing.flatMap((entry) =>
        entry.registeredAt === undefined ? [] : [formatTehranJalaliDateTime(entry.registeredAt)],
      ),
    ),
  ];
  if (registered.length === 0) {
    return 'آنالیزهای استاندارد این روش تولید در این فاصله تغییر کرده است. دوباره «ثبت روش تولید (MI)» را بزنید.';
  }
  const named = registered.map((label) => `«${label}»`).join('، ');
  return `وزن استاندارد مواد اولیهٔ تازه برای آنالیز استاندارد ${named} وارد نشده است.`;
}

function toFieldError(
  fieldError: FieldProblem,
  form: FieldTree<MiFormModel>,
): ValidationError.WithOptionalFieldTree {
  switch (fieldError.field) {
    case 'miCode':
      return { fieldTree: form.miCode, kind: 'server', message: MI_CODE_REQUIRED };
    case 'standardLength':
      return { fieldTree: form.standardLength, kind: 'server', message: STANDARD_LENGTH_REFUSED };
    case 'productId':
      return { fieldTree: form.productId, kind: 'server', message: PRODUCT_REQUIRED };
    default:
      return rootError(GENERIC_MESSAGE);
  }
}

function rootError(message: string): ValidationError.WithOptionalFieldTree {
  return { kind: 'server', message };
}

/** Whatever deleting an MI threw, as the confirmation's banner. */
export function mapMiDeleteError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return FORBIDDEN;
  }
  const usedElsewhere = recordHasDependentsMessage(error, 'delete');
  if (usedElsewhere !== undefined) {
    return usedElsewhere;
  }
  if (toProblemDetails(error)?.type === PROBLEM.entityNotFound) {
    return 'این روش تولید پیش‌تر حذف شده است. فهرست را تازه‌سازی کنید.';
  }
  return 'حذف روش تولید ممکن نشد. دوباره تلاش کنید.';
}
