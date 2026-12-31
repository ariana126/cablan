import { AppAuditAction, AppRecordType } from '../../core/audit-log/audit-log-gateway';

/** The Persian label shown for each kind of event the audit log records — for a daily BOM's review,
 * the dashboard's own words for it. `ApprovalRevoked` keeps its old label: no new entry carries it,
 * but the ones recorded before revoking went away still do. */
export const ACTION_LABELS: Readonly<Record<AppAuditAction, string>> = {
  Registered: 'ثبت',
  Edited: 'ویرایش',
  Deleted: 'حذف',
  Approved: 'تایید',
  Rejected: 'عدم تایید',
  ReturnedToPending: 'بازگشت به در انتظار تایید',
  ApprovalRevoked: 'لغو تایید',
  Imported: 'بارگذاری گروهی',
  Reverted: 'برگرداندن',
  Retired: 'کنار گذاشتن',
  Deactivated: 'غیرفعال‌سازی',
  Reactivated: 'فعال سازی دوباره',
  Moved: 'انتقال',
  Activated: 'فعال‌سازی',
  RegisteredTemporarily: 'ثبت موقت',
  Classified: 'طبقه‌بندی',
  Voided: 'ابطال',
  Closed: 'مختومه کردن',
  Reopened: 'بازگشایی',
  TermsRegistered: 'ثبت شرایط تسویه',
  TermsChanged: 'تغییر شرایط تسویه',
  DeliveriesRegistered: 'ثبت برنامه تحویل',
  DeliveriesChanged: 'تغییر برنامه تحویل',
  InvoiceConverted: 'تبدیل فاکتور',
  ConversionUndone: 'برگشت تبدیل فاکتور',
  // Finance area 4: a customer account's writes.
  ReceiptAllocated: 'تخصیص دریافت',
  AllocationUndone: 'برگشت تخصیص',
  MovedToCredit: 'انتقال به اعتبار',
  CreditMoveUndone: 'برگشت انتقال به اعتبار',
  CreditSpent: 'خرج اعتبار',
  CreditSpendUndone: 'برگشت خرج اعتبار',
  ReceiptAllocatedToSales: 'تخصیص دریافت به فروش',
  ReceiptSetAside: 'کنار گذاشتن دریافت',
  // No longer written; old entries have it.
  ReceiptBroughtBack: 'بازگرداندن به فرآیند فروش',
  OpeningCreditSet: 'ثبت اعتبار اولیه',
  OpeningObligationsRecorded: 'ثبت تعهد اولیه',
  OpeningObligationUndone: 'برگشت تعهد اولیه',
  // Finance area 5: what was decided about a bounced cheque.
  ChequeReturnedToUnpaid: 'برگشت چک به پرداخت‌نشده',
  ChequeAwaitingCollection: 'در انتظار وصول چک',
  InvoiceTermsRegistered: 'ثبت شرایط تسویه',
  InvoiceTermsChanged: 'تغییر شرایط تسویه',
  InvoiceTermsRemoved: 'حذف شرایط تسویه',
  ReturnDecided: 'تعیین تکلیف مرجوعی',
  ReturnDecisionUndone: 'برگشت تصمیم مرجوعی',
  // Finance area 7b: changes of agreement.
  LinkedAsReplacement: 'ثبت جایگزینی پیش‌فاکتور',
  LinkedAsAddOn: 'ثبت الحاقیه پیش‌فاکتور',
  LinkRemoved: 'حذف پیوند پیش‌فاکتور',
  ProformaMoneyFreed: 'آزادسازی دریافتی‌های پیش‌فاکتور',
  ReleaseUndone: 'برگشت آزادسازی پیش‌پرداخت',
  Cancelled: 'لغو',
  DayCorrected: 'اصلاح شیفت های روز',
};

/** The entries whose action reads better named for its record — the System Admin's maintenance
 * deletions and reactivation (issue #110), temporary products (issue #152), and a pro-forma's moves
 * (finance area 1). */
const RECORD_ACTION_LABELS: Readonly<
  Partial<Record<AppRecordType, Partial<Record<AppAuditAction, string>>>>
> = {
  MaintenanceExecution: { Deleted: 'حذف سابقه انجام' },
  QcExecution: { Deleted: 'حذف سابقه انجام QC' },
  PmPlanItem: { Deleted: 'حذف ردیف غیرفعال برنامه' },
  Equipment: { Deleted: 'حذف تجهیز', Reactivated: 'فعال سازی دوباره تجهیز' },
  TemporaryProductRegistration: {
    Activated: 'فعال‌سازی ثبت محصول موقت',
    Deactivated: 'غیرفعال‌سازی ثبت محصول موقت',
  },
  Product: { RegisteredTemporarily: 'ثبت محصول موقت', Classified: 'طبقه‌بندی محصول' },
  // Finance area 1: each move named as its dialog on the pro-forma's page is titled.
  Proforma: {
    Approved: 'تأیید پیش‌فاکتور',
    ReturnedToPending: 'برگشت پیش‌فاکتور به در انتظار تأیید',
    Voided: 'ابطال پیش‌فاکتور',
    Closed: 'مختومه کردن پیش‌فاکتور',
    Reopened: 'بازگشایی پیش‌فاکتور',
  },
  ShiftProgram: {
    Registered: 'ثبت برنامه شیفت',
    Edited: 'ویرایش برنامه شیفت',
    Cancelled: 'لغو برنامه شیفت',
  },
};

/** What the log's «نوع رویداد» column says for one entry. */
export function actionLabel(recordType: AppRecordType, action: AppAuditAction): string {
  return RECORD_ACTION_LABELS[recordType]?.[action] ?? ACTION_LABELS[action];
}
