import { By, PageElement } from '@serenity-js/web';
import { JalaliDateTimeField } from './jalali-datetime-field';

const dialog = () =>
  PageElement.located(
    By.role('dialog', { name: 'فیلتر بازه زمانی', exact: true }),
  ).describedAs('time filter dialog');

/** The chips of one date, a listbox labelled by that date as the page prints it. Scoping to it
 * matters: every date repeats the shift names, and chips chosen on dates outside the shown range
 * are listed again elsewhere in the dialog. */
const chipsOf = (printedDate: string) =>
  PageElement.located(By.role('listbox', { name: printedDate, exact: true }))
    .of(dialog())
    .describedAs(`shifts of ${printedDate}`);

/**
 * Lean Page Object for the «بازه زمانی» filter: its button on a page's filter bar and the shared
 * dialog it opens (`frontend/src/app/ui/time-filter-dialog/`).
 */
export const TimeFilterDialog = {
  /** «فیلتر بازه زمانی», or «فیلتر بازه زمانی، N مقدار انتخاب شده» once active, so matched
   * by prefix. */
  openButton: () =>
    PageElement.located(
      By.css('button[aria-label^="فیلتر بازه زمانی"]'),
    ).describedAs('time filter button'),

  dialog,

  /** «بر اساس شیفت» or «بازهٔ دلخواه». */
  modeChoice: (name: string) =>
    PageElement.located(By.cssContainingText('mat-button-toggle button', name))
      .of(dialog())
      .describedAs(`«${name}» mode`),

  /** The shift mode's first and last day. They have no clock, so no `timeLabel` is looked for. */
  fromDay: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'از روز',
      timeLabel: '',
      boundName: 'آغاز روزها',
    }),

  toDay: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'تا روز',
      timeLabel: '',
      boundName: 'پایان روزها',
    }),

  /** The free range's two bounds. */
  rangeFrom: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'از تاریخ',
      timeLabel: 'از ساعت',
      boundName: 'آغاز بازه',
    }),

  rangeTo: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'تا تاریخ',
      timeLabel: 'تا ساعت',
      boundName: 'پایان بازه',
    }),

  /** `printedDate` in Persian digits, `shiftName` as its chip reads. */
  shiftChip: (printedDate: string, shiftName: string) =>
    PageElement.located(By.role('option', { name: shiftName, exact: true }))
      .of(chipsOf(printedDate))
      .describedAs(`shift «${shiftName}» of ${printedDate}`),

  applyButton: () =>
    PageElement.located(By.role('button', { name: 'اعمال', exact: true }))
      .of(dialog())
      .describedAs('apply time filter button'),
};
