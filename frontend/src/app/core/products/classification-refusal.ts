import { PROBLEM, ProblemDetails } from '../http/problem-details';

/**
 * The Persian words of a refusal that the product forms and the classification's share: a value
 * missing or not allowed, a full name taken, a full folder, a family gone. `undefined` for anything
 * else, so each feature's `server-errors.ts` keeps its own message for the rest.
 */
export function classificationRefusal(problem: ProblemDetails): string | undefined {
  switch (problem.type) {
    case PROBLEM.productAttributeValueMissing:
      return `مقدار ویژگی «${problem.attributeName ?? ''}» انتخاب نشده است.`;
    case PROBLEM.productAttributeValueNotAllowed:
      return `مقدار «${problem.valueName ?? ''}» برای ویژگی «${problem.attributeName ?? ''}» در این شاخه مجاز نیست.`;
    case PROBLEM.productFullNameTaken:
      return `نام کامل «${problem.fullName ?? ''}» قبلاً برای محصول دیگری ثبت شده است.`;
    case PROBLEM.productTreeParentFull:
      return problem.folderId === null
        ? 'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'
        : 'ظرفیت یکی از پوشه‌های مسیر تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.';
    case PROBLEM.productFamilyNotFound:
      return 'این خانواده محصول دیگر وجود ندارد. صفحه را تازه‌سازی کنید.';
    case PROBLEM.productAttributeNotFound:
      return 'این ویژگی دیگر وجود ندارد. صفحه را تازه‌سازی کنید.';
  }
  return undefined;
}
