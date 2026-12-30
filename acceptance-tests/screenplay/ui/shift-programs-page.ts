import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { toPersianDigits } from '../common/persian-digits';
import { escapedForARegExp } from '../common/text-patterns';
import { inputOfFieldLabelled, xpathLiteral } from './form-field';
import { JalaliDateTimeField } from './jalali-datetime-field';
import { SelectsPage } from './selects';

const GO_TO_DATE = 'رفتن به تاریخ';

const dialog = () =>
  PageElement.located(By.role('dialog')).describedAs('the open shift dialog');

const button = (name: string) =>
  PageElement.located(By.role('button', { name, exact: true })).describedAs(
    `«${name}» button`,
  );

const buttonInTheDialog = (name: string) =>
  PageElement.located(By.role('button', { name, exact: true }))
    .of(dialog())
    .describedAs(`«${name}» button of the dialog`);

/** The inputs labelled `label` inside `scope`, one per shift row, whatever their type. The
 * `mat-form-field` / `mat-label` anchors are structural and ungated; the label's text is gated. */
const inputsIn = (scope: Answerable<PageElement>, label: string) =>
  PageElements.located(
    By.xpath(
      `.//mat-form-field[.//mat-label[normalize-space(translate(., '*', ''))=${xpathLiteral(label)}]]//input`,
    ),
  )
    .of(scope)
    .describedAs(`«${label}» fields`);

/**
 * Lean Page Object for «برنامه شیفت», `/shift-programs`, and its three dialogs: a program, the
 * correction of a day, and the confirmation of a cancellation.
 * The page writes every digit in Persian, in accessible names too.
 */
export const ShiftProgramsPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: 'برنامه شیفت', level: 1, exact: true }),
    ).describedAs('shift programs page heading'),

  defineButton: () => button('تعریف برنامه جدید'),

  editButtonOf: (programName: string) => button(`ویرایش ${programName}`),

  cancelButtonOf: (programName: string) => button(`لغو ${programName}`),

  /** Shows the week that holds the picked day; it has no time, so `timeLabel` is never looked for. */
  goToDateField: () =>
    JalaliDateTimeField.labelled({
      dateLabel: GO_TO_DATE,
      timeLabel: `ساعت ${GO_TO_DATE}`,
      boundName: GO_TO_DATE,
    }),

  /** In the card of each day the sheet shows, so its presence is the day's. Where two shift days
   * start on one date this is the first: the later one's name goes on with «، از …», its hour. */
  correctButtonOf: (date: string) =>
    button(`اصلاح شیفت\u200cهای این روز ${toPersianDigits(date)}`),

  dialog,

  programNameField: () => inputOfFieldLabelled('نام برنامه'),

  cycleDaysField: () => inputOfFieldLabelled('تعداد روزهای دوره'),

  startSelect: () => SelectsPage.selectNamed('شروع: از پایان شیفت'),

  /** «شب ۱۴۰۵/۱۰/۱۳ (پایان: ۱۴۰۵/۱۰/۱۴ ۰۶:۰۰)» — by the shift and its day, which is all the
   * Gherkin says. */
  startOption: (shiftName: string, date: string) =>
    new RegExp(
      `^${escapedForARegExp(`${shiftName} ${toPersianDigits(date)} (`)}`,
    ),

  oneTimeOption: () =>
    PageElement.located(
      By.role('radio', {
        name: 'فقط همین یک بار؛ بعد برنامه تکرارشونده قبلی ادامه پیدا کند',
        exact: true,
      }),
    ).describedAs('one-time program option'),

  repeatingOption: () =>
    PageElement.located(
      By.role('radio', { name: 'تکرار شود تا برنامه بعدی', exact: true }),
    ).describedAs('repeating program option'),

  /** The rows of one day of the cycle, the first being 1. */
  cycleDay: (day: number) =>
    PageElement.located(
      By.role('group', {
        name: `روز ${toPersianDigits(String(day))}`,
        exact: true,
      }),
    )
      .of(dialog())
      .describedAs(`day ${day} of the cycle`),

  // The shift rows repeat these names, so each is read inside a scope: a day of the cycle, or the
  // whole correction dialog, which holds one day.

  addShiftButtonIn: (scope: Answerable<PageElement>) =>
    PageElement.located(By.role('button', { name: 'افزودن شیفت', exact: true }))
      .of(scope)
      .describedAs('add shift button'),

  removeShiftButtonsIn: (scope: Answerable<PageElement>) =>
    PageElements.located(By.role('button', { name: 'حذف شیفت', exact: true }))
      .of(scope)
      .describedAs('remove shift buttons'),

  shiftNameSelectsIn: (scope: Answerable<PageElement>) =>
    PageElements.located(By.role('combobox', { name: /^نام شیفت( .*)?$/ }))
      .of(scope)
      .describedAs('shift name selects'),

  /** Only the rows whose name is «نام دلخواه» have one. */
  customNameFieldsIn: (scope: Answerable<PageElement>) =>
    inputsIn(scope, 'نام دلخواه'),

  fromFieldsIn: (scope: Answerable<PageElement>) => inputsIn(scope, 'از'),

  toFieldsIn: (scope: Answerable<PageElement>) => inputsIn(scope, 'تا'),

  submitButton: () => buttonInTheDialog('ثبت'),

  confirmCancellationButton: () => buttonInTheDialog('لغو برنامه'),

  fieldErrors: () =>
    PageElements.located(By.css('mat-error'))
      .of(dialog())
      .describedAs('field errors of the shift dialog'),
};
