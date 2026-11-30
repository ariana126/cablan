import { HttpErrorResponse } from '@angular/common/http';
import { FieldTree, ValidationError } from '@angular/forms/signals';

import {
  FieldProblem,
  MissingStandardWeightProblem,
  PROBLEM,
  ProblemDetails,
  toProblemDetails,
} from '../../core/http/problem-details';
import { recordHasDependentsMessage } from '../../core/http/record-has-dependents';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ProductNaming } from '../../core/products/products-gateway';

export interface MaterialFormModel {
  readonly name: string;
  /**
   * The id of the `AppProductMaterial` this row started as, when editing — carried alongside the
   * row itself (not reconciled by position at submit time) precisely so removing an earlier row
   * can never shift this id onto the wrong one. Absent for a row the user added in this session,
   * and always absent in `create` mode, which has no prior materials to reuse. A row keeps it when
   * its picker changes: the row is then that line's replacement (`composition-edit.ts`, issue #136).
   */
  readonly id?: string;
}

export interface ComponentFormModel {
  readonly name: string;
  readonly materials: MaterialFormModel[];
  /** Same idea as `MaterialFormModel.id`, one level up. */
  readonly id?: string;
}

export interface ProductFormModel {
  /** Path naming: the closing phrase after the folders' names (may be empty, not at the root).
   * Manual naming: the whole full name. The stored full name is the server's. */
  readonly name: string;
  /** «نحوه نام‌گذاری» (issue #141). */
  readonly naming: ProductNaming;
  readonly code: string;
  /** The «پوشه» picker's value: a folder id, or `ROOT_FOLDER` (`''` once cleared) for the root. */
  readonly folderId: string;
  readonly components: ComponentFormModel[];
}

/** The folder dialog's model. */
export interface FolderFormModel {
  readonly name: string;
  readonly code: string;
}

/** The move dialog's model: the «مقصد» picker's value (a folder id or `ROOT_FOLDER`), and a code. */
export interface MoveFormModel {
  readonly destination: string;
  /** Asked only of a product with no code yet (from before the tree); otherwise unused. */
  readonly code: string;
}

const FORBIDDEN = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const NAME_TAKEN = 'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.';
const CODE_TAKEN = 'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.';
const CODE_REFUSED = 'کد را وارد کنید؛ علامت «/» در کد مجاز نیست.';
const FOLDER_GONE = 'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.';
const UNDER_A_PRODUCT = 'زیر یک محصول نمی‌توان پوشه یا محصولی ثبت کرد.';

/** The words of a product tree refusal shared by the product form and the folder dialog, or
 * `undefined` for anything else. */
function productTreeRefusal(problem: ProblemDetails): string | undefined {
  switch (problem.type) {
    case PROBLEM.productTreeNameTaken:
      return NAME_TAKEN;
    case PROBLEM.productTreeCodeTaken:
      return CODE_TAKEN;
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
 * The two composition invariants a product must never violate — at least one component, and every
 * component carrying at least one material. Used inside the form's schema (`validate(path, ...)`),
 * which is what keeps the single root-level error banner in sync the moment a row is removed,
 * without waiting for a submit attempt. Exported separately so it is testable output-based, with
 * no `FieldTree` involved.
 */
export function validateProductComposition(model: ProductFormModel): ValidationError | undefined {
  if (model.components.length === 0) {
    return { kind: 'noComponents', message: 'هر محصول باید حداقل یک جز داشته باشد.' };
  }

  const componentWithNoMaterials = model.components.find(
    (component) => component.materials.length === 0,
  );
  if (componentWithNoMaterials !== undefined) {
    return {
      kind: 'noMaterials',
      message: `هر جز باید حداقل یک مواد اولیه داشته باشد. جز «${componentWithNoMaterials.name}» هیچ مواد اولیه‌ای ندارد.`,
    };
  }

  return undefined;
}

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

  // The product tree: the server checks the name under the folder, then the code, then the full
  // name across the tree — and owns each rule. Every refusal is said at the form root, the form's
  // one `role="alert"` banner, like this form's other refusals: a `mat-error` under a field is no
  // alert, so a refused save would look unanswered.
  const treeRefusal = productTreeRefusal(problem);
  if (treeRefusal !== undefined) {
    return [rootError(treeRefusal)];
  }

  // The client-side schema already blocks a submit that would violate either invariant — see
  // `validateProductComposition` — so these two cases are a defensive fallback, not the primary
  // path. Both are root-level, mirroring the client-side check they duplicate.
  if (problem.type === PROBLEM.productMustHaveAtLeastOneComponent) {
    return [rootError('هر محصول باید حداقل یک جز داشته باشد.')];
  }

  if (problem.type === PROBLEM.productComponentMustHaveAtLeastOneMaterial) {
    return [rootError('هر جز باید حداقل یک مواد اولیه داشته باشد.')];
  }

  if (problem.type === PROBLEM.componentNameAlreadyExists) {
    return [
      targetComponentNameOrRoot(form, problem.name, 'این نام قبلاً برای جز دیگری ثبت شده است.'),
    ];
  }

  if (problem.type === PROBLEM.materialNameAlreadyExists) {
    return [
      targetMaterialNameOrRoot(
        form,
        problem.name,
        'این نام قبلاً برای مواد اولیهٔ دیگری ثبت شده است.',
      ),
    ];
  }

  // Unlike the pair above, these two are a real, reachable path rather than a defensive one: the
  // picker only ever offers already-registered names, but the registered list is a snapshot taken
  // when this dialog opened — a name removed from `components`/`materials` in the meantime still
  // surfaces here rather than crashing the submit.
  if (problem.type === PROBLEM.componentNotRegistered) {
    return [
      targetComponentNameOrRoot(
        form,
        problem.componentName,
        'این جز ثبت نشده است. ابتدا آن را از صفحهٔ «مدیریت اجزا» ثبت کنید.',
      ),
    ];
  }

  if (problem.type === PROBLEM.materialNotRegistered) {
    return [
      targetMaterialNameOrRoot(
        form,
        problem.materialName,
        'این مواد اولیه ثبت نشده است. ابتدا آن را از صفحهٔ «مدیریت مواد اولیه» ثبت کنید.',
      ),
    ];
  }

  if (problem.type === PROBLEM.entityNotFound) {
    return [rootError('این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.')];
  }

  // Issue #136, the System Admin's composition correction. The weights dialog refuses an empty or
  // non-positive weight first, so a missing one means the product's standard BOMs changed between
  // asking and sending.
  if (problem.type === PROBLEM.standardWeightRequired) {
    return [rootError(standardWeightRequiredMessage(problem.missing ?? []))];
  }

  if (problem.type === PROBLEM.productCompositionDuplicateEntry) {
    return [
      rootError(
        problem.materialName !== undefined
          ? `مواد اولیه «${problem.materialName}» نمی‌تواند دو بار در جز «${problem.componentName ?? ''}» باشد.`
          : `جز «${problem.componentName ?? ''}» نمی‌تواند دو بار در محصول باشد.`,
      ),
    ];
  }

  // Each row carries only the id it opened with, so neither is reachable from this form unless the
  // product changed under it.
  if (
    problem.type === PROBLEM.productCompositionEntryClaimedTwice ||
    problem.type === PROBLEM.productCompositionEntryNotFound
  ) {
    return [rootError(COMPOSITION_CHANGED)];
  }

  return [rootError(GENERIC_MESSAGE)];
}

const COMPOSITION_CHANGED =
  'ترکیب این محصول با آنچه فرم نشان می‌دهد یکی نیست. فرم را ببندید و دوباره باز کنید.';

/** «… برای آنالیز استاندارد «MI-100»، «MI-200» وارد نشده است.» — each MI code once. */
function standardWeightRequiredMessage(missing: readonly MissingStandardWeightProblem[]): string {
  const miCodes = [
    ...new Set(missing.map((entry) => entry.miCode).filter((code) => code !== undefined)),
  ];
  if (miCodes.length === 0) {
    return 'آنالیزهای استاندارد این محصول در این فاصله تغییر کرده است. دوباره «ثبت محصول» را بزنید.';
  }
  const named = miCodes.map((code) => `«${code}»`).join('، ');
  return `وزن استاندارد مواد اولیهٔ تازه برای آنالیز استاندارد ${named} وارد نشده است.`;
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
      // Nested component/material names are also validated server-side, but the client-side
      // `required()` rules on every row already block a submit carrying an empty one — see
      // `product-form-dialog.ts`. There is no reliable field path to target here (the backend
      // reports the array property, not an index), so this falls through to the form root.
      return rootError(GENERIC_MESSAGE);
  }
}

/** Finds the component sharing the conflicting name and targets its own field; falls back to the
 * form root when no row matches (e.g. the row was renamed again before the response arrived). */
function targetComponentNameOrRoot(
  form: FieldTree<ProductFormModel>,
  name: string | undefined,
  message: string,
): ValidationError.WithOptionalFieldTree {
  const components = form().value().components;
  const index =
    name === undefined ? -1 : components.findIndex((component) => component.name === name);

  return index === -1
    ? rootError(message)
    : { fieldTree: form.components[index].name, kind: 'server', message };
}

/** Same idea as `targetComponentNameOrRoot`, one level down. */
function targetMaterialNameOrRoot(
  form: FieldTree<ProductFormModel>,
  name: string | undefined,
  message: string,
): ValidationError.WithOptionalFieldTree {
  const components = form().value().components;

  if (name !== undefined) {
    for (let componentIndex = 0; componentIndex < components.length; componentIndex += 1) {
      const materialIndex = components[componentIndex].materials.findIndex(
        (material) => material.name === name,
      );
      if (materialIndex !== -1) {
        return {
          fieldTree: form.components[componentIndex].materials[materialIndex].name,
          kind: 'server',
          message,
        };
      }
    }
  }

  return rootError(message);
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
    case PROBLEM.productTreeCodeTaken:
      return atDestination('در پوشهٔ مقصد، پوشه یا محصولی با همین کد وجود دارد.');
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
