import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppDailyPmTask } from '../../core/maintenance/pm-schedule-gateway';
import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
import { DailyPmSchedulePage } from './daily-pm-schedule-page';
import { RecordExecutionDialog } from './record-execution-dialog';

const TASKS: AppDailyPmTask[] = [
  {
    equipmentId: 'e1',
    equipmentName: 'اکسترودر 1',
    planItemId: 'p1',
    activityId: 'a1',
    activityName: 'تعویض روغن',
    activitySpecialty: 'mechanical',
    dueDate: '2026-10-07',
    status: 'due',
    daysOverdue: 0,
  },
  {
    equipmentId: 'e1',
    equipmentName: 'اکسترودر 1',
    planItemId: 'p2',
    activityId: 'a2',
    activityName: 'بررسی تابلو برق',
    activitySpecialty: 'mechanical',
    dueDate: '2026-10-02',
    status: 'overdue',
    daysOverdue: 5,
  },
];

/** Two pieces of equipment, every group: the API's order is equipment name, then plan order. */
const GROUPED: AppDailyPmTask[] = [
  { ...TASKS[0], planItemId: 'p1', activityName: 'تعویض روغن', activitySpecialty: 'mechanical' },
  { ...TASKS[0], planItemId: 'p2', activityName: 'بررسی تابلو', activitySpecialty: 'electrical' },
  { ...TASKS[0], planItemId: 'p3', activityName: 'روانکاری', activitySpecialty: null },
  { ...TASKS[0], planItemId: 'p4', activityName: 'گریسکاری', activitySpecialty: 'mechanical' },
  {
    ...TASKS[0],
    equipmentId: 'e2',
    equipmentName: 'کشش 2',
    planItemId: 'p5',
    activityName: 'تعویض تسمه',
    activitySpecialty: 'mechanical',
  },
];

/**
 * Four pieces of equipment in the API's order, two of them with overdue work: «کشش 2» one overdue
 * and one due, «کشش 4» one overdue, «اکسترودر 1» and «کشش 3» one due each.
 */
const MIXED: AppDailyPmTask[] = [
  { ...TASKS[0], planItemId: 'm1', activityName: 'تعویض روغن' },
  {
    ...TASKS[1],
    equipmentId: 'e2',
    equipmentName: 'کشش 2',
    planItemId: 'm2',
    activityName: 'تعویض تسمه',
  },
  {
    ...TASKS[0],
    equipmentId: 'e2',
    equipmentName: 'کشش 2',
    planItemId: 'm3',
    activityName: 'روانکاری',
  },
  { ...TASKS[0], equipmentId: 'e3', equipmentName: 'کشش 3', planItemId: 'm4' },
  {
    ...TASKS[1],
    equipmentId: 'e4',
    equipmentName: 'کشش 4',
    planItemId: 'm5',
    activityName: 'گریسکاری',
  },
];

const URL = '/api/pm-schedule/daily';

function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(DailyPmSchedulePage);
  TestBed.inject(ApplicationRef).tick();
  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

async function loaded(tasks: unknown[] = TASKS) {
  const context = setUp();
  context.httpMock.expectOne({ method: 'GET', url: URL }).flush(tasks);
  await context.fixture.whenStable();
  return context;
}

const texts = (elements: Iterable<Element>): string[] =>
  Array.from(elements).map((element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '');

const titleOf = (panel: Element): string =>
  texts([panel.querySelector('.equipment-tasks__title')!])[0];

/** Every equipment's name, in the page's order. */
const titles = (root: Element): string[] =>
  Array.from(root.querySelectorAll('mat-expansion-panel')).map(titleOf);

/** The panel of one equipment, found by its name. */
const panel = (root: Element, equipmentName: string): Element | undefined =>
  Array.from(root.querySelectorAll('mat-expansion-panel')).find(
    (candidate) => titleOf(candidate) === equipmentName,
  );

/** Clicks an equipment's header, opening or closing it. */
async function toggle(
  context: { fixture: { whenStable(): Promise<unknown> }; root: Element },
  equipmentName: string,
): Promise<void> {
  panel(context.root, equipmentName)!
    .querySelector<HTMLElement>('mat-expansion-panel-header')!
    .click();
  await context.fixture.whenStable();
}

/** The names of the equipment whose activities are showing. */
const openNames = (root: Element): string[] =>
  Array.from(root.querySelectorAll('mat-expansion-panel'))
    .filter(
      (candidate) =>
        candidate.querySelector('mat-expansion-panel-header')?.getAttribute('aria-expanded') ===
        'true',
    )
    .map(titleOf);

/** Loaded, with the named equipment opened. */
async function opened(tasks: unknown[], ...equipmentNames: string[]) {
  const context = await loaded(tasks);
  for (const equipmentName of equipmentNames) {
    await toggle(context, equipmentName);
  }
  return context;
}

/** «ثبت انجام» of a task, the dialog stubbed to answer `recorded`. */
function record(root: Element, activityName: string, equipmentName: string, recorded: unknown) {
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
    afterClosed: () => of(recorded),
  } as MatDialogRef<unknown, boolean>);
  root
    .querySelector<HTMLButtonElement>(`[aria-label="ثبت انجام ${activityName} ${equipmentName}"]`)!
    .click();
  TestBed.inject(ApplicationRef).tick();
}

describe('DailyPmSchedulePage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('opens with «برنامه روزانه PM» as its heading', async () => {
    const { root } = await loaded();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('برنامه روزانه PM');
  });

  // Without a loading signal an empty list could not be told from one still on its way.
  it('shows a progress bar until the list arrives, and none after', async () => {
    const { fixture, httpMock, root } = setUp();

    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();

    httpMock.expectOne({ method: 'GET', url: URL }).flush(TASKS);
    await fixture.whenStable();

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  /** A region inside `root`, found by the heading that names it. */
  const region = (root: Element, heading: string): Element | undefined =>
    Array.from(root.querySelectorAll('section[aria-labelledby]')).find(
      (section) =>
        texts([root.querySelector(`#${section.getAttribute('aria-labelledby')}`)!])[0] === heading,
    );

  describe('the list of equipment', () => {
    it('opens as a closed list of equipment', async () => {
      const { root } = await loaded(GROUPED);

      expect(titles(root)).toEqual(['اکسترودر 1', 'کشش 2']);
      expect(openNames(root)).toEqual([]);
      expect(root.querySelector('table')).toBeNull();
    });

    it('puts equipment with overdue work first, in the API’s order otherwise', async () => {
      const { root } = await loaded(MIXED);

      expect(titles(root)).toEqual(['کشش 2', 'کشش 4', 'اکسترودر 1', 'کشش 3']);
    });

    it('sums up the work in the header', async () => {
      const { root } = await loaded(TASKS);
      const extruder = panel(root, 'اکسترودر 1')!;
      const overdue = extruder.querySelector('.equipment-tasks__overdue')!;

      expect(texts(extruder.querySelectorAll('.equipment-tasks__count'))).toEqual([
        '۲ فعالیت برای انجام',
      ]);
      expect(texts([overdue])).toEqual(['۱ عقب افتاده']);
      expect(overdue.classList.contains('equipment-tasks__overdue--any')).toBe(true);
      expect(overdue.querySelector('mat-icon')).not.toBeNull();
    });

    it('writes the overdue number when it is zero, unmarked', async () => {
      const { root } = await loaded(GROUPED);
      const drawing = panel(root, 'کشش 2')!;
      const overdue = drawing.querySelector('.equipment-tasks__overdue')!;

      expect(texts(drawing.querySelectorAll('.equipment-tasks__count'))).toEqual([
        '۱ فعالیت برای انجام',
      ]);
      expect(texts([overdue])).toEqual(['۰ عقب افتاده']);
      expect(overdue.classList.contains('equipment-tasks__overdue--any')).toBe(false);
      expect(overdue.querySelector('mat-icon')).toBeNull();
    });

    it('shows an equipment’s activities on a click, and hides them on another', async () => {
      const context = await loaded(GROUPED);

      await toggle(context, 'اکسترودر 1');
      expect(openNames(context.root)).toEqual(['اکسترودر 1']);

      await toggle(context, 'اکسترودر 1');
      expect(openNames(context.root)).toEqual([]);
    });

    it('keeps several open at once', async () => {
      const { root } = await opened(GROUPED, 'اکسترودر 1', 'کشش 2');

      expect(openNames(root)).toEqual(['اکسترودر 1', 'کشش 2']);
    });

    it('keeps the equipment open after a recording', async () => {
      const { fixture, httpMock, root } = await opened(MIXED, 'کشش 2');

      record(root, 'تعویض تسمه', 'کشش 2', true);
      httpMock
        .expectOne({ method: 'GET', url: URL })
        .flush(MIXED.filter((task) => task.planItemId !== 'm2'));
      await fixture.whenStable();

      expect(titles(root)).toEqual(['کشش 4', 'اکسترودر 1', 'کشش 2', 'کشش 3']);
      expect(openNames(root)).toEqual(['کشش 2']);
      expect(panel(root, 'کشش 2')!.querySelectorAll('tbody tr.mat-mdc-row')).toHaveLength(1);
    });

    it('drops equipment with no work left', async () => {
      const { fixture, httpMock, root } = await opened(MIXED, 'کشش 2', 'کشش 4');

      record(root, 'گریسکاری', 'کشش 4', true);
      httpMock
        .expectOne({ method: 'GET', url: URL })
        .flush(MIXED.filter((task) => task.planItemId !== 'm5'));
      await fixture.whenStable();

      expect(titles(root)).not.toContain('کشش 4');
      expect(openNames(root)).toEqual(['کشش 2']);
    });

    it('keeps it open through a failed re-read', async () => {
      const { fixture, httpMock, root } = await opened(MIXED, 'کشش 2');

      record(root, 'تعویض تسمه', 'کشش 2', true);
      httpMock
        .expectOne({ method: 'GET', url: URL })
        .flush({ title: 'Boom' }, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.trim() === 'تلاش دوباره')!
        .click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne({ method: 'GET', url: URL }).flush(MIXED);
      await fixture.whenStable();

      expect(openNames(root)).toEqual(['کشش 2']);
    });
  });

  it('groups an equipment’s tasks into «مکانیک», «برق» and «تخصص تعیین نشده», each its own table, keeping the API’s order', async () => {
    const { root } = await opened(GROUPED, 'اکسترودر 1', 'کشش 2');
    const extruder = panel(root, 'اکسترودر 1')!;

    expect(texts(extruder.querySelectorAll('h3'))).toEqual(['مکانیک', 'برق', 'تخصص تعیین نشده']);
    const activities = (specialty: string) =>
      texts(region(extruder, specialty)!.querySelectorAll('tbody td.mat-column-activity'));
    expect(activities('برق')).toEqual(['بررسی تابلو']);
    expect(activities('مکانیک')).toEqual(['تعویض روغن', 'گریسکاری']);
    expect(activities('تخصص تعیین نشده')).toEqual(['روانکاری']);
    expect(extruder.querySelectorAll('table')).toHaveLength(3);
    expect(texts(panel(root, 'کشش 2')!.querySelectorAll('h3'))).toEqual(['مکانیک']);
  });

  // The equipment's panel already names it, so its rows do not repeat it (issue #112).
  it('keeps the same columns in every group’s table, the equipment not among them', async () => {
    const { root } = await opened(GROUPED, 'اکسترودر 1', 'کشش 2');

    for (const table of Array.from(root.querySelectorAll('table'))) {
      expect(texts(table.querySelectorAll('thead th')).slice(0, 4)).toEqual([
        'فعالیت',
        'موعد',
        'وضعیت',
        'روزهای تاخیر',
      ]);
    }
  });

  it('heads the table with the activity, due date, status and days overdue', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');

    expect(texts(root.querySelectorAll('thead th')).slice(0, 4)).toEqual([
      'فعالیت',
      'موعد',
      'وضعیت',
      'روزهای تاخیر',
    ]);
  });

  it('marks an overdue row beyond its status word', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');
    const rows = root.querySelectorAll('tbody tr.mat-mdc-row');

    expect(rows[0].classList.contains('task-row--overdue')).toBe(false);
    expect(rows[1].classList.contains('task-row--overdue')).toBe(true);
  });

  // A value pushed to the end edge under a header left on the start edge reads as the next column's.
  it('lines every value up under its own column header', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');

    expect(endAlignedColumns(root.querySelector('table')!)).toEqual({
      headers: [false, true, false, true, false],
      cells: [false, true, false, true, false],
    });
  });

  it('shows each task with its Jalali due date, status and days overdue in Persian digits', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');
    const rows = root.querySelectorAll('tbody tr.mat-mdc-row');

    expect(texts(rows[0].querySelectorAll('td')).slice(0, 4)).toEqual([
      'تعویض روغن',
      '۱۴۰۵/۰۷/۱۵',
      'سررسیده',
      '۰',
    ]);
    expect(texts(rows[1].querySelectorAll('td')).slice(0, 4)).toEqual([
      'بررسی تابلو برق',
      '۱۴۰۵/۰۷/۱۰',
      'عقب افتاده',
      '۵',
    ]);
  });

  // The message, with no progress bar, is what tells "nothing is due" from "not loaded yet".
  it('says so in a paragraph when nothing is due, with no table', async () => {
    const { root } = await loaded([]);

    expect(root.querySelector('table')).toBeNull();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
    expect(texts(root.querySelectorAll('p'))).toContain('امروز کار سررسیده یا عقب افتاده‌ای نیست.');
  });

  it('opens the record dialog from the row’s «ثبت انجام», then re-reads the list', async () => {
    const { fixture, httpMock, root } = await opened(TASKS, 'اکسترودر 1');
    const open = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown, boolean>);

    const button = root.querySelector<HTMLButtonElement>(
      '[aria-label="ثبت انجام تعویض روغن اکسترودر 1"]',
    );
    expect(button?.textContent?.trim()).toBe('ثبت انجام');
    button?.click();
    TestBed.inject(ApplicationRef).tick();

    expect(open).toHaveBeenCalledWith(RecordExecutionDialog, { data: { task: TASKS[0] } });
    httpMock.expectOne({ method: 'GET', url: URL }).flush([TASKS[1]]);
    await fixture.whenStable();

    expect(root.querySelectorAll('tbody tr.mat-mdc-row')).toHaveLength(1);
  });

  it('confirms a recording in a snackbar', async () => {
    const { fixture, httpMock, root } = await opened(TASKS, 'اکسترودر 1');
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as MatDialogRef<unknown, boolean>);
    const snackBar = vi.spyOn(TestBed.inject(MatSnackBar), 'open');

    root
      .querySelector<HTMLButtonElement>('[aria-label="ثبت انجام تعویض روغن اکسترودر 1"]')
      ?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne({ method: 'GET', url: URL }).flush([TASKS[1]]);
    await fixture.whenStable();

    expect(snackBar).toHaveBeenCalledWith(
      'انجام «تعویض روغن» برای «اکسترودر 1» ثبت شد.',
      undefined,
      { duration: 5000 },
    );
  });

  it('says nothing when the dialog closes unrecorded', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(undefined),
    } as MatDialogRef<unknown, boolean>);
    const snackBar = vi.spyOn(TestBed.inject(MatSnackBar), 'open');

    root
      .querySelector<HTMLButtonElement>('[aria-label="ثبت انجام تعویض روغن اکسترودر 1"]')
      ?.click();
    TestBed.inject(ApplicationRef).tick();

    expect(snackBar).not.toHaveBeenCalled();
  });

  it('says access is denied when the API refuses the list', async () => {
    const { fixture, httpMock, root } = setUp();

    httpMock
      .expectOne({ method: 'GET', url: URL })
      .flush({ title: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect(root.textContent).toContain('شما دسترسی لازم برای مشاهده این بخش را ندارید.');
  });
});
