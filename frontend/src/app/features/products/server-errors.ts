import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';

import {
  FieldProblem,
  PROBLEM,
  ProblemDetails,
  toProblemDetails,
} from '../../core/http/problem-details';
import { recordHasDependentsMessage } from '../../core/http/record-has-dependents';
import { classificationRefusal } from '../../core/products/classification-refusal';
import { ProductNaming } from '../../core/products/products-gateway';

/** One attribute of the chosen family, with the value chosen for it. */
export interface AttributeChoice {
  readonly attributeId: string;
  readonly attributeName: string;
  /** `''` until one is chosen. */
  readonly valueId: string;
}

/** How a new product is registered: by a family and its values, or — a temporary product, while the
 * System Admin allows them (issue #152) — by its full name alone. */
export type RegistrationWay = 'classified' | 'temporary';

export interface ProductFormModel {
  readonly way: RegistrationWay;
  /** `''` until one is chosen. */
  readonly familyId: string;
  /** The family's attributes, in tree order. */
  readonly values: readonly AttributeChoice[];
  readonly naming: ProductNaming;
  /** The whole full name, in manual naming. */
  readonly name: string;
  /** The name typed for a temporary product, kept apart so neither way loses its own. */
  readonly temporaryName: string;
  /** Its own code, on an edit; a new product's is the server's to assign. */
  readonly code: string;
}

/** The folder dialog's model. */
export interface FolderCodeFormModel {
  readonly code: string;
}

type FormErrors = readonly ValidationError.WithOptionalFieldTree[];

const FORBIDDEN = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const GENERIC_MESSAGE = 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.';
const CODE_TAKEN = 'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.';
export const NAME_REQUIRED = 'نام کامل را وارد کنید.';
/** A code edited to anything but two digits — said by the forms, and for the API's own refusal. */
export const CODE_REFUSED = 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.';

const rootError = (message: string): ValidationError.WithOptionalFieldTree => ({
  kind: 'server',
  message,
});

/**
 * Turns whatever the products gateway threw into the errors `submit()` applies to the product
 * form. Branches on `type`, never `detail` — see `core/http/problem-details.ts`. Every refusal but
 * a field's own is said at the form root, the form's one `role="alert"` banner: a `mat-error` under
 * a field is no alert, so a refused save would look unanswered. `missing` is what an
 * `entity-not-found` is about: the product itself, or a value chosen for it.
 */
export function mapProductFormError(
  error: unknown,
  form: FieldTree<ProductFormModel>,
  missing: 'choice' | 'product' = 'product',
): FormErrors {
  return mapEditError(
    error,
    ({ field }) => {
      switch (field) {
        case 'name':
          return {
            fieldTree: form.way().value() === 'temporary' ? form.temporaryName : form.name,
            kind: 'server',
            message: NAME_REQUIRED,
          };
        case 'code':
          return { fieldTree: form.code, kind: 'server', message: CODE_REFUSED };
      }
      return rootError(GENERIC_MESSAGE);
    },
    (problem) =>
      problem.type === PROBLEM.entityNotFound
        ? missing === 'choice'
          ? 'یکی از مقادیر انتخاب شده دیگر وجود ندارد. انتخاب‌ها را بازبینی کنید.'
          : 'این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.'
        : problem.type === PROBLEM.temporaryProductRegistrationDisabled
          ? 'ثبت محصول موقت غیرفعال است.'
          : problem.type === PROBLEM.productAlreadyClassified
            ? 'این محصول پیش‌تر طبقه‌بندی شده است. صفحه را تازه‌سازی کنید.'
            : classificationRefusal(problem),
  );
}

/** The refusals of a new or classified product that mean the families changed since the form read
 * them. */
const OUTDATED_CHOICES: readonly (string | undefined)[] = [
  PROBLEM.entityNotFound,
  PROBLEM.productFamilyNotFound,
  PROBLEM.productAttributeValueMissing,
  PROBLEM.productAttributeValueNotAllowed,
];

/** Whether a save was refused because the families it was chosen from are out of date. Not when what
 * is gone is `productId`, the product being classified: that is the same `entity-not-found`. */
export function isOutdatedChoice(error: unknown, productId?: string): boolean {
  const problem = toProblemDetails(error);
  if (problem === undefined || !OUTDATED_CHOICES.includes(problem.type)) {
    return false;
  }
  return (
    problem.type !== PROBLEM.entityNotFound ||
    productId === undefined ||
    problem.entityId !== productId
  );
}

/**
 * The folder dialog's refusals. A folder in use (a product below it has an MI) is refused through
 * `recordHasDependentsMessage`; the System Admin's correction of it is `CorrectionConfirmation`'s,
 * before this is reached.
 */
export function mapFolderCodeError(
  error: unknown,
  form: FieldTree<FolderCodeFormModel>,
): FormErrors {
  return mapEditError(
    error,
    ({ field }) =>
      field === 'code'
        ? { fieldTree: form.code, kind: 'server', message: CODE_REFUSED }
        : rootError(GENERIC_MESSAGE),
    (problem) =>
      problem.type === PROBLEM.productFolderNotFound
        ? 'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.'
        : undefined,
  );
}

function mapEditError(
  error: unknown,
  toFieldError: (problem: FieldProblem) => ValidationError.WithOptionalFieldTree,
  refusal: (problem: ProblemDetails) => string | undefined,
): FormErrors {
  // Checked by status rather than by `type`, because the contract's 403 response carries no `type`
  // member at all. Any 403 here means the caller's permissions changed mid-session; the backend is
  // what actually enforced it.
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return [rootError(FORBIDDEN)];
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return [rootError(UNREACHABLE)];
  }
  // Another record references this one (issue #94): say where, so the visitor knows why.
  const usedElsewhere = recordHasDependentsMessage(error, 'edit');
  if (usedElsewhere !== undefined) {
    return [rootError(usedElsewhere)];
  }
  if (problem.type === PROBLEM.validationError) {
    return (problem.errors ?? []).map(toFieldError);
  }
  if (problem.type === PROBLEM.productTreeCodeTaken) {
    return [rootError(CODE_TAKEN)];
  }
  return [rootError(refusal(problem) ?? GENERIC_MESSAGE)];
}

/** Turns whatever `ProductsGateway.delete` threw into the message the delete-confirmation dialog shows. */
export function mapDeleteError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return FORBIDDEN;
  }

  const usedElsewhere = recordHasDependentsMessage(error, 'delete');
  if (usedElsewhere !== undefined) {
    return usedElsewhere;
  }

  const problem = toProblemDetails(error);
  if (problem?.type === PROBLEM.entityNotFound) {
    return 'این محصول پیش‌تر حذف شده است. فهرست را تازه‌سازی کنید.';
  }

  return 'حذف محصول ممکن نشد. دوباره تلاش کنید.';
}
