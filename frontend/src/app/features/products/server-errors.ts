import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';

import {
  FieldProblem,
  PROBLEM,
  ProblemDetails,
  toProblemDetails,
} from '../../core/http/problem-details';
import { recordHasDependentsMessage } from '../../core/http/record-has-dependents';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ProductNaming } from '../../core/products/products-gateway';

export interface ProductFormModel {
  /** Path naming: the closing phrase after the folders' names (may be empty, not at the root).
   * Manual naming: the whole full name. The stored full name is the server's. */
  readonly name: string;
  /** «نحوه نام‌گذاری» (issue #141). */
  readonly naming: ProductNaming;
  /** Its own code — on an edit that leaves it in its folder; otherwise the server assigns it. */
  readonly code: string;
  /** The «پوشه» picker's value: a folder id, or `ROOT_FOLDER` (`''` once cleared) for the root. */
  readonly folderId: string;
}

/** The folder dialog's model. */
export interface FolderFormModel {
  readonly name: string;
  /** Its own code, on an edit; a new folder's is assigned by the server. */
  readonly code: string;
}

/** The move dialog's model: the «مقصد» picker's value, a folder id or `ROOT_FOLDER`. */
export interface MoveFormModel {
  readonly destination: string;
}

const FORBIDDEN = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const NAME_TAKEN = 'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.';
const CODE_TAKEN = 'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.';
/** A code edited to anything but two digits — said by the forms, and for the API's own refusal. */
export const CODE_REFUSED = 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.';
const FOLDER_GONE = 'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.';
const UNDER_A_PRODUCT = 'زیر یک محصول نمی‌توان پوشه یا محصولی ثبت کرد.';

/** Folders and products share the 99 codes of one parent; `folder` is what the full one is called
 * where it is said. */
function parentFullMessage(folderId: string | null | undefined, folder: string): string {
  return folderId === null
    ? 'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'
    : `ظرفیت ${folder} تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.`;
}

/** The words of a product tree refusal shared by the product form and the folder dialog, or
 * `undefined` for anything else. */
function productTreeRefusal(problem: ProblemDetails): string | undefined {
  switch (problem.type) {
    case PROBLEM.productTreeNameTaken:
      return NAME_TAKEN;
    case PROBLEM.productTreeCodeTaken:
      return CODE_TAKEN;
    case PROBLEM.productTreeParentFull:
      return parentFullMessage(problem.folderId, 'این پوشه');
    case PROBLEM.productFullNameTaken:
      return fullNameTakenMessage(problem.fullName);
    case PROBLEM.productCannotHaveChildren:
      return UNDER_A_PRODUCT;
    case PROBLEM.productFolderNotFound:
      return FOLDER_GONE;
  }
  return undefined;
}

/** «نام کامل «شبکه UTP مس» قبلاً برای محصول دیگری ثبت شده است.» */
function fullNameTakenMessage(fullName: string | undefined): string {
  return `نام کامل «${fullName ?? ''}» قبلاً برای محصول دیگری ثبت شده است.`;
}

const GENERIC_MESSAGE = 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.';

/**
 * Turns whatever the products gateway threw into the errors `submit()` applies to a create or edit
 * form. Branches on `type`, never `detail` — see `core/http/problem-details.ts`. Every message here
 * is written client-side in Persian; none of it echoes anything the API sent.
 */
export function mapProductFormError(
  error: unknown,
  form: FieldTree<ProductFormModel>,
): readonly ValidationError.WithOptionalFieldTree[] {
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
    return (problem.errors ?? []).map((fieldError) => toFieldError(fieldError, form));
  }

  // The product tree: the server checks the name under the folder, then the code (or that
  // one is left), then the full name across the tree — and owns each rule. Every refusal is said at the form root, the form's
  // one `role="alert"` banner, like this form's other refusals: a `mat-error` under a field is no
  // alert, so a refused save would look unanswered.
  const treeRefusal = productTreeRefusal(problem);
  if (treeRefusal !== undefined) {
    return [rootError(treeRefusal)];
  }

  if (problem.type === PROBLEM.entityNotFound) {
    return [rootError('این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.')];
  }

  return [rootError(GENERIC_MESSAGE)];
}

/** The API's refusal of an empty full name (issue #141), worded for the field's label. */
const EMPTY_FULL_NAME: Readonly<Record<ProductNaming, string>> = {
  path: 'نام کامل محصول خالی است؛ عبارت تکمیلی را وارد کنید.',
  manual: 'نام کامل را وارد کنید.',
};

function toFieldError(
  fieldError: FieldProblem,
  form: FieldTree<ProductFormModel>,
): ValidationError.WithOptionalFieldTree {
  switch (fieldError.field) {
    case 'name':
      return {
        fieldTree: form.name,
        kind: 'server',
        message: EMPTY_FULL_NAME[form.naming().value()],
      };
    case 'code':
      return { fieldTree: form.code, kind: 'server', message: CODE_REFUSED };
    default:
      return rootError(GENERIC_MESSAGE);
  }
}

function rootError(message: string): ValidationError.WithOptionalFieldTree {
  return { kind: 'server', message };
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

/**
 * The folder dialog's refusals — registering a folder, or renaming / re-coding one. A folder in use
 * (a product below it has a standard BOM) is refused through `recordHasDependentsMessage`; the
 * System Admin's correction of it is `CorrectionConfirmation`'s, before this is reached.
 */
export function mapFolderFormError(
  error: unknown,
  form: FieldTree<FolderFormModel>,
): readonly ValidationError.WithOptionalFieldTree[] {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return [rootError(FORBIDDEN)];
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return [rootError(UNREACHABLE)];
  }
  const usedElsewhere = recordHasDependentsMessage(error, 'edit');
  if (usedElsewhere !== undefined) {
    return [rootError(usedElsewhere)];
  }
  if (problem.type === PROBLEM.validationError) {
    return (problem.errors ?? []).map((fieldError): ValidationError.WithOptionalFieldTree => {
      if (fieldError.field === 'name') {
        return { fieldTree: form.name, kind: 'server', message: 'نام را وارد کنید.' };
      }
      if (fieldError.field === 'code') {
        return { fieldTree: form.code, kind: 'server', message: CODE_REFUSED };
      }
      return rootError(GENERIC_MESSAGE);
    });
  }
  // Said in the dialog's alert, as in the product form.
  return [rootError(productTreeRefusal(problem) ?? GENERIC_MESSAGE)];
}

/** The move dialog's refusals, for a folder or a product — all said in the dialog's alert. */
export function mapMoveError(error: unknown): readonly ValidationError.WithOptionalFieldTree[] {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return [rootError(FORBIDDEN)];
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return [rootError(UNREACHABLE)];
  }
  const usedElsewhere = recordHasDependentsMessage(error, 'edit');
  if (usedElsewhere !== undefined) {
    return [rootError(usedElsewhere)];
  }
  // Said in the dialog's alert, not under «مقصد»: a field error is no alert.
  const atDestination = (message: string): ValidationError.WithOptionalFieldTree[] => [
    rootError(message),
  ];
  switch (problem.type) {
    case PROBLEM.productFolderMoveIntoItself:
      return atDestination('پوشه را نمی‌توان به خودش یا یکی از زیرپوشه‌هایش منتقل کرد.');
    case PROBLEM.productTreeNameTaken:
      return atDestination('در پوشهٔ مقصد، پوشه یا محصولی با همین نام وجود دارد.');
    case PROBLEM.productTreeParentFull:
      return atDestination(parentFullMessage(problem.folderId, 'پوشهٔ مقصد'));
    case PROBLEM.productFullNameTaken:
      return atDestination(fullNameTakenMessage(problem.fullName));
    case PROBLEM.productCannotHaveChildren:
      return atDestination(UNDER_A_PRODUCT);
    case PROBLEM.productFolderNotFound:
      return atDestination(FOLDER_GONE);
    case PROBLEM.entityNotFound:
      return [rootError('این محصول دیگر وجود ندارد. صفحه را تازه‌سازی کنید.')];
  }
  return [rootError(GENERIC_MESSAGE)];
}

/**
 * The folder delete confirmation's refusals. A folder with any product below it is refused (kind
 * `product`), worded for a folder — the products are filed under it, not using it.
 */
export function mapFolderDeleteError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return FORBIDDEN;
  }
  const problem = toProblemDetails(error);
  if (problem?.type === PROBLEM.recordHasDependents) {
    const products = (problem.dependents ?? []).find((entry) => entry.kind === 'product');
    if (products !== undefined) {
      const names = products.names ?? [];
      const count = formatPersianNumber(products.count ?? names.length);
      const named = names.length > 0 ? ` («${names.join('، ')}»)` : '';
      return `امکان حذف این پوشه وجود ندارد، زیرا ${count} محصول${named} زیر آن ثبت شده است.`;
    }
    return recordHasDependentsMessage(error, 'delete') ?? GENERIC_MESSAGE;
  }
  if (problem?.type === PROBLEM.productFolderNotFound) {
    return 'این پوشه پیش‌تر حذف شده است. صفحه را تازه‌سازی کنید.';
  }
  return 'حذف پوشه ممکن نشد. دوباره تلاش کنید.';
}
