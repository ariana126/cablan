import { describe, expect, it } from 'vitest';

import { fieldLabel, fieldValue } from './field-labels';

describe('fieldLabel', () => {
  it('translates a known technical field key to its Persian label', () => {
    expect(fieldLabel('standardLength')).toBe('متراژ استاندارد');
  });

  // Issue #142: a standard BOM no longer has a brand, but entries recorded before still name it.
  it("still names a standard BOM's former brand field", () => {
    expect(fieldLabel('brand')).toBe('برند');
  });

  // Finance area 1: a pro-forma's move — its subject, status, approval date and reason.
  it.each([
    ['proforma', 'پیش‌فاکتور'],
    ['status', 'وضعیت'],
    ['approvalDate', 'تاریخ تأیید'],
    ['reason', 'دلیل'],
    // Finance area 2: its settlement terms and delivery schedule.
    ['settlementTerms', 'شرایط تسویه'],
    ['deliveries', 'برنامه تحویل'],
    // Finance area 3: an invoice's conversion and its undo.
    ['invoice', 'فاکتور'],
    ['invoiceAmount', 'مبلغ فاکتور برای پیش‌فاکتور'],
    ['prepaymentShare', 'سهم پیش‌پرداخت'],
    ['firmObligations', 'تعهد قطعی'],
    ['forecastShrinks', 'کاهش پیش‌بینی'],
    ['surplus', 'مازاد'],
    // Finance area 4: a customer account's writes.
    ['receipt', 'دریافت'],
    ['allocations', 'تخصیص'],
    ['obligation', 'تعهد'],
    ['amount', 'مبلغ'],
    ['openingCredit', 'اعتبار اولیه'],
    // Issue 193: the opening obligations recorded, and the one undone.
    ['openingObligations', 'تعهدهای اولیه'],
    ['openingObligation', 'تعهد اولیه'],
    // Finance area 7: what a sales return's decision did.
    ['salesReturn', 'مرجوعی'],
    ['obligations', 'کسر از تعهد'],
    ['credit', 'به اعتبار'],
    ['forecast', 'برگشت به پیش‌بینی'],
    // Finance area 7b: the other pro-forma of a link, and what a close released.
    ['linkedProforma', 'پیش‌فاکتور پیوندشده'],
    ['released', 'آزادشده'],
  ])("names a pro-forma move's '%s' line", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });

  it("shows a pro-forma move's values as the API words them", () => {
    expect(fieldValue('status', 'تأییدشده')).toBe('تأییدشده');
    expect(fieldValue('approvalDate', '1405/09/12')).toBe('1405/09/12');
    expect(fieldValue('reason', '')).toBe('—');
  });

  // Issue #101: an order's lines — its number, each MI code, and an edit's whole list.
  it("names an order's fields as the orders page heads its columns", () => {
    expect(fieldLabel('orderNumber')).toBe('شماره سفارش');
    expect(fieldLabel('miCode')).toBe('کد MI');
    expect(fieldLabel('miCodes')).toBe('روش‌های تولید (MI)');
  });

  // Issue #167: an MI field is named «روش تولید (MI)»; its number stays «کد MI».
  it('names the MI field «روش تولید (MI)»', () => {
    expect(fieldLabel('manufacturingInstructionId')).toBe('روش تولید (MI)');
    expect(fieldLabel('standardBomMiCode')).toBe('کد MI آنالیز استاندارد');
  });

  // The lines of a classified product's entry.
  it.each([
    ['name', 'نام'],
    ['code', 'کد'],
    ['naming', 'نحوه نام‌گذاری'],
    ['fullName', 'نام کامل'],
    ['fullCode', 'کد کامل'],
  ])("names a classified product's '%s' line", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });

  it("translates a material's code key", () => {
    expect(fieldLabel('code')).toBe('کد');
  });

  it("translates the product's name key with the BOM pages' own column label", () => {
    expect(fieldLabel('productName')).toBe('نام محصول');
  });

  // Issue #147: an MI's product changed — its code is recorded beside its id and name.
  it("names a product's code as the MI list heads that column", () => {
    expect(fieldLabel('productCode')).toBe('کد محصول');
  });

  // Issue #149: families, attributes and their allowed values.
  it.each([
    ['values', 'مقادیر'],
    ['value:جنس هادی', 'مقدار جنس هادی'],
    ['treeOrder', 'ترتیب در درخت'],
    ['nameOrder', 'ترتیب در نام'],
    ['allowedValues:مقطع هادی', 'مقادیر مجاز مقطع هادی'],
    ['allowedValues:مقطع هادی:مس › 0.52', 'مقادیر مجاز مقطع هادی در شاخه مس › 0.52'],
  ])("names the product classification's change line '%s'", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });

  it("translates a daily BOM's registeredBy key with the BOM page's own column label", () => {
    expect(fieldLabel('registeredBy')).toBe('کنترلگر');
  });

  it('translates a composition line key with the word the app uses for a component', () => {
    expect(fieldLabel('component')).toBe('جز');
  });

  // Issue #122: a product's components reordered — the values are already the names in order.
  it("names a product's component-order line", () => {
    expect(fieldLabel('componentOrder')).toBe('ترتیب اجزا');
    expect(fieldValue('componentOrder', 'هادی، عایق، روکش')).toBe('هادی، عایق، روکش');
  });

  it.each([
    ['approvalStatus', 'وضعیت تایید'],
    ['reviewedBy', 'تایید/رد کننده'],
    ['managementNote', 'توضیحات مدیریت'],
    // The reviewer's key before it was renamed — older entries still carry it.
    ['approvedBy', 'تایید/رد کننده'],
  ])(
    "translates a daily BOM's review key '%s' with the dashboard's own column label",
    (field, label) => {
      expect(fieldLabel(field)).toBe(label);
    },
  );

  it.each([
    ['code', 'کد'],
    ['fullName', 'نام کامل'],
    ['fullCode', 'کد کامل'],
    ['parent', 'پوشه والد'],
  ])("names the product tree's '%s' line", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });

  it("names a daily BOM's material-weight line by its component and material", () => {
    expect(fieldLabel('materialWeight:مغزی:مسی')).toBe('وزن جز مغزی مواد اولیه مسی');
  });

  it("names a daily BOM's sample length «طول نمونه» (issue #143)", () => {
    expect(fieldLabel('sampleLength')).toBe('طول نمونه');
  });

  it('keeps a colon inside a material name rather than splitting on it', () => {
    expect(fieldLabel('materialWeight:روکش:PVC:A')).toBe('وزن جز روکش مواد اولیه PVC:A');
  });

  it.each([
    ['intervalDays', 'دوره (روز)'],
    ['firstDueDate', 'اولین موعد'],
    ['dueDate', 'موعد'],
    ['performedBy', 'انجام دهنده'],
    ['performedAt', 'زمان انجام'],
    ['notes', 'توضیحات'],
    ['activity', 'فعالیت'],
    ['equipment', 'تجهیز'],
    ['pmPlanItem', 'برنامه PM'],
  ])(
    "translates the maintenance key '%s' with the maintenance pages' own label",
    (field, label) => {
      expect(fieldLabel(field)).toBe(label);
    },
  );

  // Issue #108: an activity's specialty and an execution's operating hours, in the pages' words.
  it('names a specialty and operating hours as the maintenance pages do', () => {
    expect(fieldLabel('specialty')).toBe('تخصص');
    expect(fieldLabel('operatingHours')).toBe('ساعت کارکرد دستگاه');
  });

  // Issue #119: an assignment's line on the equipment, and a QC record's own fields.
  it('names the QC fields as the QC pages do', () => {
    expect(fieldLabel('qcActivity')).toBe('فعالیت QC');
    expect(fieldLabel('trackingNumber')).toBe('شماره ردیابی');
    expect(fieldLabel('equipment')).toBe('تجهیز');
    expect(fieldLabel('activity')).toBe('فعالیت');
    expect(fieldLabel('performedAt')).toBe('زمان انجام');
    expect(fieldLabel('notes')).toBe('توضیحات');
  });

  it("names a QC record's result and its two values as the QC pages do", () => {
    expect(fieldLabel('result')).toBe('نتیجه');
    expect(fieldValue('result', 'ok')).toBe('مشکلی نبود');
    expect(fieldValue('result', 'issue')).toBe('ایراد داشت');
  });

  // A reactivation's line per rescheduled row (issue #110): `firstDueDate:<activity>`.
  it("names a reactivation's rescheduled row by its activity", () => {
    expect(fieldLabel('firstDueDate:تعویض روغن')).toBe('اولین موعد تازه تعویض روغن');
  });

  it('falls back to the raw key for a field it has no translation for', () => {
    expect(fieldLabel('someFutureField')).toBe('someFutureField');
  });
});

describe('fieldValue', () => {
  it.each(['dueDate', 'firstDueDate'])("shows the ISO calendar date of '%s' in Jalali", (field) => {
    expect(fieldValue(field, '2026-09-23')).toBe('۱۴۰۵/۰۷/۰۱');
  });

  it("shows a reactivation's new first due date in Jalali", () => {
    expect(fieldValue('firstDueDate:تعویض روغن', '2026-09-23')).toBe('۱۴۰۵/۰۷/۰۱');
  });

  it('shows when a PM job was performed as a Jalali date and time', () => {
    expect(fieldValue('performedAt', '2026-09-23T07:00:00.000Z')).toMatch(
      /^۱۴۰۵\/۰۷\/۰۱ [۰-۹]{2}:[۰-۹]{2}$/,
    );
  });

  it.each([
    ['technical_manager', 'مدیر فنی'],
    ['pm_inspector', 'بازرس PM'],
  ])("translates the maintenance role value '%s'", (value, label) => {
    expect(fieldValue('role', value)).toBe(label);
  });

  it.each([
    ['system_admin', 'مدیر سیستم'],
    ['management', 'مدیر بازرسی'],
    ['qc_inspector', 'بازرس خط'],
    ['reporter', 'گزارشگیر'],
  ])("translates the role value '%s' with the users page's own role label", (value, label) => {
    expect(fieldValue('role', value)).toBe(label);
  });

  it.each([
    ['true', 'بله'],
    ['false', 'خیر'],
  ])("translates the active value '%s' with the standard BOMs page's own label", (value, label) => {
    expect(fieldValue('active', value)).toBe(label);
  });

  it('falls back to the raw value for a role it has no translation for', () => {
    expect(fieldValue('role', 'auditor')).toBe('auditor');
  });

  it.each([
    ['electrical', 'برق'],
    ['mechanical', 'مکانیک'],
  ])('shows the specialty %s in Persian', (value, label) => {
    expect(fieldValue('specialty', value)).toBe(label);
  });

  it('leaves the value of a field with no value vocabulary untouched', () => {
    expect(fieldValue('brand', 'true')).toBe('true');
  });

  it('shows an empty side as the empty placeholder, whatever the field', () => {
    expect(fieldValue('role', '')).toBe('—');
    expect(fieldValue('active', '')).toBe('—');
    expect(fieldValue('brand', '')).toBe('—');
  });

  it.each([
    ['pending', 'در انتظار تایید'],
    ['approved', 'تایید'],
    ['rejected', 'عدم تایید'],
    // Pending's stored value before it was renamed — older entries still carry it.
    ['unapproved', 'در انتظار تایید'],
  ])("translates the approval status '%s' in words", (value, label) => {
    expect(fieldValue('approvalStatus', value)).toBe(label);
  });

  it.each(['reviewedBy', 'approvedBy'])('shows the reviewer (%s) by name', (field) => {
    expect(fieldValue(field, 'مصطفی')).toBe('مصطفی');
  });

  it.each(['reviewedBy', 'approvedBy', 'managementNote'])(
    'shows a missing %s as a plain hyphen, the way every review column shows it',
    (field) => {
      expect(fieldValue(field, '')).toBe('-');
    },
  );

  it('shows a management note as written', () => {
    expect(fieldValue('managementNote', 'وزن مس خارج از محدوده است')).toBe(
      'وزن مس خارج از محدوده است',
    );
  });
});

describe("a shift program's entry", () => {
  it.each([
    ['name', 'نام'],
    ['kind', 'نوع برنامه'],
    ['startsAt', 'شروع'],
    ['cycleDays', 'تعداد روزهای دوره'],
    ['day:1', 'روز ۱'],
    ['day:12', 'روز ۱۲'],
    ['shifts', 'شیفت ها'],
    ['day', 'روز'],
  ])("names its '%s' line", (field, label) => {
    expect(fieldLabel(field)).toBe(label);
  });

  it.each([
    ['startsAt', '1405/10/14 06:00', '۱۴۰۵/۱۰/۱۴ ۰۶:۰۰'],
    ['cycleDays', '7', '۷'],
    ['day', '1405/10/16', '۱۴۰۵/۱۰/۱۶'],
    ['day:1', 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00', 'صبح ۰۶:۰۰ تا ۱۸:۰۰، شب ۱۸:۰۰ تا ۰۶:۰۰'],
    // A shift's own name keeps the digits it was given.
    ['shifts', 'شیفت 2 06:00 تا 12:00', 'شیفت 2 ۰۶:۰۰ تا ۱۲:۰۰'],
    ['kind', 'یک باره', 'یک باره'],
    ['day:2', '', '—'],
  ])("shows the times and numbers of its '%s' in Persian digits", (field, value, shown) => {
    expect(fieldValue(field, value)).toBe(shown);
  });
});
