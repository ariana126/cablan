import { Role } from '../../api/model';
import { ACTIVE_LABELS } from '../../core/i18n/active-labels';
import {
  approvalStatusLabel,
  NO_MANAGEMENT_NOTE,
  NO_REVIEWER,
} from '../../core/i18n/approval-labels';
import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { formatJalaliDateTime } from '../../core/date/jalali-datetime';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { QC_RESULT_LABELS } from '../../core/qc/qc-result';
import { ROLE_LABELS } from '../../core/i18n/role-labels';
import { SPECIALTY_LABELS } from '../../core/i18n/specialty-labels';

/**
 * `AuditLogGateway.changes`'s `field` values are the technical DTO keys the backend edited — e.g.
 * `standardLength`, `brand`, `trackingNumber` — one vocabulary shared across every record type this
 * audit log covers (the BOM side's and the maintenance records alike). This is a
 * **best-effort** map, not an exhaustive one: `fieldLabel` falls back to the raw key for anything not
 * listed here, so a field this map hasn't caught up with still renders — just untranslated — rather
 * than disappearing or throwing.
 */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  // Finance area 1: a pro-forma's move — its subject, and the lines the API writes already in
  // Persian (the status words, a Jalali approval day), so no value map is needed.
  proforma: 'پیش‌فاکتور',
  status: 'وضعیت',
  approvalDate: 'تاریخ تأیید',
  reason: 'دلیل',
  // Finance area 2: its terms and schedule, each value already written by the API in Persian.
  settlementTerms: 'شرایط تسویه',
  deliveries: 'برنامه تحویل',
  // Finance area 3: an invoice's conversion and its undo, each value written by the API (amounts
  // grouped, dates Jalali).
  invoice: 'فاکتور',
  invoiceAmount: 'مبلغ فاکتور برای پیش‌فاکتور',
  prepaymentShare: 'سهم پیش‌پرداخت',
  firmObligations: 'تعهد قطعی',
  forecastShrinks: 'کاهش پیش‌بینی',
  surplus: 'مازاد',
  // Finance area 4: a customer account's writes, each value written by the API (receipts by their
  // label, obligations by title and pro-forma, amounts grouped).
  receipt: 'دریافت',
  allocations: 'تخصیص',
  obligation: 'تعهد',
  amount: 'مبلغ',
  openingCredit: 'اعتبار اولیه',
  openingObligations: 'تعهدهای اولیه',
  openingObligation: 'تعهد اولیه',
  // Finance area 7: what a sales return's decision did, each value written by the API.
  salesReturn: 'مرجوعی',
  obligations: 'کسر از تعهد',
  credit: 'به اعتبار',
  forecast: 'برگشت به پیش‌بینی',
  // Finance area 7b: a link's other pro-forma, and what a close released.
  linkedProforma: 'پیش‌فاکتور پیوندشده',
  released: 'آزادشده',
  // Shared / User
  name: 'نام',
  username: 'نام کاربری',
  role: 'نقش',
  // Material, and a product tree folder's or product's own code
  code: 'کد',
  // The product classification (issue #149): an attribute's values as registered, a family's orders
  values: 'مقادیر',
  treeOrder: 'ترتیب در درخت',
  nameOrder: 'ترتیب در نام',
  // A product's naming, its value worded by the API
  naming: 'نحوه نام‌گذاری',
  // The product tree: a folder's or product's full name and code, and the parent of a folder moved
  // by hand, before the tree was the classification's projection
  fullName: 'نام کامل',
  fullCode: 'کد کامل',
  parent: 'پوشه والد',
  // ManufacturingInstruction / StandardBom / Bom
  miCode: 'کد MI',
  // Issue #142 dropped the brand from a standard BOM (it is part of the product's name now); kept so
  // the entries recorded before that still read in Persian.
  brand: 'برند',
  standardLength: 'متراژ استاندارد',
  active: 'فعال',
  productId: 'محصول',
  // An MI's product changed (issue #147): its code, as the MI list heads that column
  productCode: 'کد محصول',
  // StandardBom / Bom — the product's name, as both BOM pages head that column
  productName: 'نام محصول',
  // Bom
  orderNumber: 'شماره سفارش',
  trackingNumber: 'شماره ردیابی',
  standardBomId: 'آنالیز استاندارد',
  // A daily BOM's MI code was keyed so before MIs; entries recorded then still carry it.
  standardBomMiCode: 'کد MI آنالیز استاندارد',
  manufacturingInstructionId: 'روش تولید (MI)',
  // The sample a daily BOM's per-metre weights were measured on (issue #143)
  sampleLength: 'طول نمونه',
  // Order (issue #101): `miCode` is one assigned code (above); an edit's whole list is `miCodes`.
  miCodes: 'روش‌های تولید (MI)',
  // Who registered a daily BOM — /boms heads that column «کنترلگر»
  registeredBy: 'کنترلگر',
  // Product / StandardBom / Bom composition — one line per component, "<component>: <materials>"
  component: 'جز',
  // A product's components reordered (issue #122); each side is the names in order, «هادی، عایق، روکش»
  componentOrder: 'ترتیب اجزا',
  // A daily BOM's review — the dashboard and the report head these columns the same way
  approvalStatus: 'وضعیت تایید',
  reviewedBy: 'تایید/رد کننده',
  managementNote: 'توضیحات مدیریت',
  // The reviewer's key before the review could reject; entries recorded then still carry it.
  approvedBy: 'تایید/رد کننده',
  // Shared free text
  description: 'توضیحات',
  weight: 'وزن',
  // Maintenance — the maintenance pages' own column and field labels. `pmPlanItem` names an
  // interval change's plan item as «{equipment}: {activity}».
  equipment: 'تجهیز',
  activity: 'فعالیت',
  intervalDays: 'دوره (روز)',
  firstDueDate: 'اولین موعد',
  dueDate: 'موعد',
  performedBy: 'انجام دهنده',
  performedAt: 'زمان انجام',
  notes: 'توضیحات',
  pmPlanItem: 'برنامه PM',
  // An activity's specialty and an execution's reported operating hours (issue #108).
  specialty: 'تخصص',
  operatingHours: 'ساعت کارکرد دستگاه',
  // Production QC (issue #119): an equipment's assignment line names the activity; a QC record's
  // own fields (equipment, activity, performedAt, performedBy, trackingNumber, notes) are above.
  qcActivity: 'فعالیت QC',
  // A QC record's result.
  result: 'نتیجه',
  // A shift program, and one day's shifts corrected; `day` is that day, an entry's subject. Each
  // value is already written by the API in Persian, its digits Latin.
  kind: 'نوع برنامه',
  startsAt: 'شروع',
  cycleDays: 'تعداد روزهای دوره',
  shifts: 'شیفت ها',
  day: 'روز',
};

/** `materialWeight:<component>:<material>` — a daily BOM edit that only moved existing lines'
 * weights is recorded one line per material. The component name is everything up to the first
 * colon after the prefix; the material keeps any colon of its own. */
const MATERIAL_WEIGHT_FIELD = /^materialWeight:([^:]*):(.*)$/;

/** `firstDueDate:<activity>` — one line per plan row a reactivation restarted from a new first due
 * date (issue #110); the activity keeps any colon of its own. */
const RESCHEDULED_FIRST_DUE_DATE_FIELD = /^firstDueDate:(.*)$/;

/** `value:<attribute>` — one value of an attribute added, renamed or removed. */
const ATTRIBUTE_VALUE_FIELD = /^value:(.*)$/;

/** `allowedValues:<attribute>[:<branch>]` — the values a family allows, in all branches or in one
 * («مس › 0.52»). The attribute is everything up to the first colon after the prefix. */
const ALLOWED_VALUES_FIELD = /^allowedValues:([^:]*)(?::(.*))?$/;

/** `day:<n>` — the shifts of a shift program's nth cycle day. */
const CYCLE_DAY_FIELD = /^day:(\d+)$/;

/** Translates a technical field key into its Persian label, or returns the key itself when this map
 * has no translation for it yet. A material-weight line reads «وزن جز {component} مواد اولیه
 * {material}». */
export function fieldLabel(field: string): string {
  const weight = MATERIAL_WEIGHT_FIELD.exec(field);
  if (weight) {
    return `وزن جز ${weight[1]} مواد اولیه ${weight[2]}`;
  }
  const rescheduled = RESCHEDULED_FIRST_DUE_DATE_FIELD.exec(field);
  if (rescheduled) {
    return `اولین موعد تازه ${rescheduled[1]}`;
  }
  const attributeValue = ATTRIBUTE_VALUE_FIELD.exec(field);
  if (attributeValue) {
    return `مقدار ${attributeValue[1]}`;
  }
  const allowed = ALLOWED_VALUES_FIELD.exec(field);
  if (allowed) {
    const [, attribute, branch] = allowed;
    return branch === undefined
      ? `مقادیر مجاز ${attribute}`
      : `مقادیر مجاز ${attribute} در شاخه ${branch}`;
  }
  const cycleDay = CYCLE_DAY_FIELD.exec(field);
  if (cycleDay) {
    return `روز ${toPersianDigits(cycleDay[1])}`;
  }
  return FIELD_LABELS[field] ?? field;
}

/** The app's usual placeholder for a value that isn't there — the side a `Registered` entry has
 * nothing before, a `Deleted` one nothing after, and an edit's added/removed component line. */
const EMPTY_VALUE = '—';

/**
 * Per-field vocabularies for the handful of fields whose *values* are technical too — a role's enum
 * key, a boolean flag serialised as `'true'`/`'false'`. Each reuses the label its own page already
 * shows, so the audit log never names a value differently from where it was set. Like
 * `FIELD_LABELS`, best-effort: a value missing from its field's map passes through untranslated.
 */
const VALUE_LABELS: Readonly<Record<string, ReadonlyMap<string, string>>> = {
  role: new Map(Object.entries(ROLE_LABELS) as [Role, string][]),
  specialty: new Map(Object.entries(SPECIALTY_LABELS)),
  result: new Map(Object.entries(QC_RESULT_LABELS)),
  active: new Map([...ACTIVE_LABELS].map(([flag, label]) => [String(flag), label])),
  approvalStatus: new Map([
    ...(['pending', 'approved', 'rejected'] as const).map(
      (status) => [status, approvalStatusLabel(status)] as const,
    ),
    // Pending's stored value before the review could reject; older entries still carry it.
    ['unapproved', approvalStatusLabel('pending')],
  ]),
};

/**
 * Fields whose empty side reads differently from `EMPTY_VALUE`. A missing reviewer or management
 * note is a hyphen on every surface that shows one (the report, the dashboard, the export), so the
 * audit log says it the same way.
 */
const EMPTY_VALUES: Readonly<Record<string, string>> = {
  reviewedBy: NO_REVIEWER,
  approvedBy: NO_REVIEWER,
  managementNote: NO_MANAGEMENT_NOTE,
};

/**
 * Fields whose value is a date the API stores as ISO: a PM due date (a calendar day) and when a PM
 * job was done (an instant, in the viewer's own time zone) — shown in Jalali, as on the maintenance
 * pages. Text that does not parse passes through as it came.
 */
const DATE_VALUES: Readonly<Record<string, (value: string) => string>> = {
  dueDate: formatJalaliCalendarDate,
  firstDueDate: formatJalaliCalendarDate,
  performedAt: (value) => {
    const instant = new Date(value);
    return Number.isNaN(instant.getTime()) ? value : formatJalaliDateTime(instant);
  },
};

/** A day's shifts, «صبح 06:00 تا 18:00»: the clock times alone, for a shift's own name may hold
 * digits. */
const withPersianTimes = (shifts: string): string =>
  shifts.replace(/\b\d{2}:\d{2}\b/g, toPersianDigits);

/** A shift program's values, which the API writes with Latin digits. */
const LATIN_DIGIT_VALUES: Readonly<Record<string, (value: string) => string>> = {
  startsAt: toPersianDigits,
  cycleDays: toPersianDigits,
  day: toPersianDigits,
  shifts: withPersianTimes,
};

/** Renders one side of a change for display: `—` (or the field's own placeholder) when that side is
 * empty, a date field's Jalali text, the field's Persian value label when it has one, and the raw
 * value otherwise. */
export function fieldValue(field: string, value: string): string {
  if (value === '') {
    return EMPTY_VALUES[field] ?? EMPTY_VALUE;
  }
  const persian = (CYCLE_DAY_FIELD.test(field) ? withPersianTimes : LATIN_DIGIT_VALUES[field])?.(
    value,
  );
  if (persian !== undefined) {
    return persian;
  }
  const date =
    DATE_VALUES[RESCHEDULED_FIRST_DUE_DATE_FIELD.test(field) ? 'firstDueDate' : field]?.(value);
  if (date !== undefined) {
    return date === '—' ? value : date;
  }
  return VALUE_LABELS[field]?.get(value) ?? value;
}
