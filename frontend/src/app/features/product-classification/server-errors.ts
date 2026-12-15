import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';

import { PROBLEM, ProblemDetails, toProblemDetails } from '../../core/http/problem-details';
import { recordHasDependentsMessage, RefusedChange } from '../../core/http/record-has-dependents';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { classificationRefusal } from '../../core/products/classification-refusal';

export const NAME_REQUIRED = 'نام را وارد کنید.';

/** How many branches or products a refusal names before it counts the rest. */
const MOST_NAMED = 5;

/**
 * Why a change of the product classification was refused, as one Persian text for the open dialog's
 * or section's alert. Branches on `type`, never `detail` — see `core/http/problem-details.ts`. A
 * change that only waits to be confirmed never reaches this: `ClassificationConfirmation` asks.
 */
export function classificationErrorMessage(error: unknown, change: RefusedChange = 'edit'): string {
  // By status: the contract's 403 carries no `type`.
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return 'شما اجازهٔ انجام این عملیات را ندارید.';
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
  }
  return (
    recordHasDependentsMessage(error, change) ??
    classificationRefusal(problem) ??
    structureRefusal(problem) ??
    'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.'
  );
}

function structureRefusal(problem: ProblemDetails): string | undefined {
  const products = (problem.products ?? []).map(String);
  switch (problem.type) {
    case PROBLEM.productFamilyNameTaken:
      return `خانواده دیگری با نام «${problem.name ?? ''}» ثبت شده است.`;
    case PROBLEM.productAttributeNameTaken:
      return `ویژگی دیگری با نام «${problem.name ?? ''}» ثبت شده است.`;
    case PROBLEM.productAttributeValueNameTaken:
      return `این ویژگی مقدار دیگری با نام «${problem.name ?? ''}» دارد.`;
    case PROBLEM.productFullNamesClash:
      return `با این تغییر، محصولات ${named(products, 'محصول')} هم‌نام می‌شوند.`;
    case PROBLEM.productFamilyAttributeValuesMissing:
      return `مقدار «${problem.attributeName ?? ''}» برای ${named(products, 'محصول')} تعیین نشده است.`;
    case PROBLEM.productFamilyStructureIncomplete:
      return `ابتدا برای این شاخه‌ها مقدار مجاز تعیین کنید: ${named(problem.branches ?? [], 'شاخه')}.`;
    case PROBLEM.productFamilyStructureTooLarge:
      return 'ترکیب‌های مجاز این خانواده بیش از اندازه زیاد است و ترتیب درخت آن را نمی‌توان تغییر داد. ابتدا مقادیر مجاز را کمتر کنید.';
    case PROBLEM.entityNotFound:
      return 'این مورد دیگر وجود ندارد. صفحه را تازه‌سازی کنید.';
    case PROBLEM.validationError:
      // The one order-dependent rule a form can't check: later lists of single branches need it.
      return problem.errors?.some(({ field }) => field === 'values')
        ? 'برای این جایگاه، دست‌کم یک مقدار مجاز انتخاب کنید.'
        : undefined;
  }
  return undefined;
}

/** «الف» و «ب» و ۳ محصول دیگر */
function named(names: readonly string[], kind: string): string {
  const rest = names.length - MOST_NAMED;
  return [
    ...names.slice(0, MOST_NAMED).map((name) => `«${name}»`),
    ...(rest > 0 ? [`${formatPersianNumber(rest)} ${kind} دیگر`] : []),
  ].join(' و ');
}

/** The refusals of a dialog with a name field: an unusable name under it, the rest in its alert. */
export function mapNamedFormError(
  error: unknown,
  nameField: FieldTree<string>,
): readonly ValidationError.WithOptionalFieldTree[] {
  const problem = toProblemDetails(error);
  if (
    problem?.type === PROBLEM.validationError &&
    problem.errors?.some(({ field }) => field === 'name')
  ) {
    return [{ fieldTree: nameField, kind: 'server', message: NAME_REQUIRED }];
  }
  return [{ kind: 'server', message: classificationErrorMessage(error) }];
}
