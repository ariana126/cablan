import { describe, expect, it } from 'vitest';

import { ACTION_LABELS, actionLabel } from './action-labels';

describe('ACTION_LABELS', () => {
  it.each([
    ['Registered', 'ثبت'],
    ['Edited', 'ویرایش'],
    ['Deleted', 'حذف'],
    ['Approved', 'تایید'],
    ['Rejected', 'عدم تایید'],
    ['ReturnedToPending', 'بازگشت به در انتظار تایید'],
    // Revocation no longer exists, but entries recorded before it went still do.
    ['ApprovalRevoked', 'لغو تایید'],
    ['Imported', 'بارگذاری گروهی'],
    ['Reverted', 'برگرداندن'],
    // Equipment taken out of service — kept, so not a deletion.
    ['Retired', 'کنار گذاشتن'],
    // A PM plan row taken out of the plan for good — kept, so not a deletion either.
    ['Deactivated', 'غیرفعال‌سازی'],
    // Retired equipment back in service (issue #110).
    ['Reactivated', 'فعال سازی دوباره'],
    // A folder or product moved to another place in the product tree.
    ['Moved', 'انتقال'],
    // Issue #152: temporary product registration switched on, and a product registered by it.
    ['Activated', 'فعال‌سازی'],
    ['RegisteredTemporarily', 'ثبت موقت'],
    // A product without a family given one in place.
    ['Classified', 'طبقه‌بندی'],
    // Finance area 1: a pro-forma voided, closed, and reopened.
    ['Voided', 'ابطال'],
    ['Closed', 'مختومه کردن'],
    ['Reopened', 'بازگشایی'],
    // Finance area 2: a pro-forma's settlement terms and delivery schedule saved.
    ['TermsRegistered', 'ثبت شرایط تسویه'],
    ['TermsChanged', 'تغییر شرایط تسویه'],
    ['DeliveriesRegistered', 'ثبت برنامه تحویل'],
    ['DeliveriesChanged', 'تغییر برنامه تحویل'],
    // Finance area 3: an invoice of a pro-forma converted, and the conversion undone.
    ['InvoiceConverted', 'تبدیل فاکتور'],
    ['ConversionUndone', 'برگشت تبدیل فاکتور'],
    // Finance area 4: a customer account's receipts, allocations and credit.
    ['ReceiptAllocated', 'تخصیص دریافت'],
    ['AllocationUndone', 'برگشت تخصیص'],
    ['MovedToCredit', 'انتقال به اعتبار'],
    ['CreditMoveUndone', 'برگشت انتقال به اعتبار'],
    ['CreditSpent', 'خرج اعتبار'],
    ['CreditSpendUndone', 'برگشت خرج اعتبار'],
    ['ReceiptAllocatedToSales', 'تخصیص دریافت به فروش'],
    ['Cancelled', 'لغو'],
    ['DayCorrected', 'اصلاح شیفت های روز'],
    ['ReceiptSetAside', 'کنار گذاشتن دریافت'],
    ['ReceiptBroughtBack', 'بازگرداندن به فرآیند فروش'],
    ['OpeningCreditSet', 'ثبت اعتبار اولیه'],
    ['OpeningObligationsRecorded', 'ثبت تعهد اولیه'],
    ['OpeningObligationUndone', 'برگشت تعهد اولیه'],
    // Finance area 5: what was decided about a bounced cheque.
    ['ChequeReturnedToUnpaid', 'برگشت چک به پرداخت‌نشده'],
    ['ChequeAwaitingCollection', 'در انتظار وصول چک'],
    // Finance area 3b: the terms of an invoice without a pro-forma.
    ['InvoiceTermsRegistered', 'ثبت شرایط تسویه'],
    ['InvoiceTermsChanged', 'تغییر شرایط تسویه'],
    ['InvoiceTermsRemoved', 'حذف شرایط تسویه'],
    // Finance area 7: a sales return decided, and the decision undone.
    ['ReturnDecided', 'تعیین تکلیف مرجوعی'],
    ['ReturnDecisionUndone', 'برگشت تصمیم مرجوعی'],
    // Finance area 7b: a pro-forma's links, and what an ending did on the customer's account.
    ['LinkedAsReplacement', 'ثبت جایگزینی پیش‌فاکتور'],
    ['LinkedAsAddOn', 'ثبت الحاقیه پیش‌فاکتور'],
    ['LinkRemoved', 'حذف پیوند پیش‌فاکتور'],
    ['ProformaMoneyFreed', 'آزادسازی دریافتی‌های پیش‌فاکتور'],
    ['ReleaseUndone', 'برگشت آزادسازی پیش‌پرداخت'],
  ] as const)("names the '%s' action in Persian", (action, label) => {
    expect(ACTION_LABELS[action]).toBe(label);
  });
});

describe('actionLabel', () => {
  // Issue #110: the System Admin's deletions and reactivation, named for what went or came back.
  it.each([
    ['MaintenanceExecution', 'Deleted', 'حذف سابقه انجام'],
    ['QcExecution', 'Deleted', 'حذف سابقه انجام QC'],
    ['PmPlanItem', 'Deleted', 'حذف ردیف غیرفعال برنامه'],
    ['Equipment', 'Deleted', 'حذف تجهیز'],
    ['Equipment', 'Reactivated', 'فعال سازی دوباره تجهیز'],
    ['TemporaryProductRegistration', 'Activated', 'فعال‌سازی ثبت محصول موقت'],
    ['TemporaryProductRegistration', 'Deactivated', 'غیرفعال‌سازی ثبت محصول موقت'],
    ['Product', 'RegisteredTemporarily', 'ثبت محصول موقت'],
    ['Product', 'Classified', 'طبقه‌بندی محصول'],
    // Finance area 1: each move of a pro-forma, named as its dialog is titled.
    ['Proforma', 'Approved', 'تأیید پیش‌فاکتور'],
    ['Proforma', 'ReturnedToPending', 'برگشت پیش‌فاکتور به در انتظار تأیید'],
    ['Proforma', 'Voided', 'ابطال پیش‌فاکتور'],
    ['Proforma', 'Closed', 'مختومه کردن پیش‌فاکتور'],
    ['Proforma', 'Reopened', 'بازگشایی پیش‌فاکتور'],
    ['ShiftProgram', 'Registered', 'ثبت برنامه شیفت'],
    ['ShiftProgram', 'Edited', 'ویرایش برنامه شیفت'],
    ['ShiftProgram', 'Cancelled', 'لغو برنامه شیفت'],
    ['ShiftProgram', 'DayCorrected', 'اصلاح شیفت های روز'],
  ] as const)("names a '%s' '%s' entry by what it did to it", (recordType, action, label) => {
    expect(actionLabel(recordType, action)).toBe(label);
  });

  it('names every other entry by its action alone', () => {
    expect(actionLabel('Material', 'Deleted')).toBe('حذف');
    expect(actionLabel('Equipment', 'Retired')).toBe('کنار گذاشتن');
  });
});
