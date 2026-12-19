import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppDailyPmTask } from '../../core/maintenance/pm-schedule-gateway';
import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
import { DailyPmSchedulePage } from './daily-pm-schedule-page';
import { PmRecordingDialog, PmRecordingDialogData } from './pm-recording-dialog';
import { PmScanDialog, PmScannedEquipment } from './pm-scan-dialog';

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

const scanButton = (root: Element) =>
  Array.from(root.querySelectorAll('button')).filter(
    (button) => button.textContent?.trim() === 'اسکن QR تجهیز',
  );

/** The scanned equipment, as the scan dialog closes with it: its rows of today's list. */
const scannedOf = (tasks: readonly AppDailyPmTask[], equipmentId: string): PmScannedEquipment => {
  const own = tasks.filter((task) => task.equipmentId === equipmentId);
  return { id: equipmentId, name: own[0].equipmentName, tasks: own };
};

/** The scan closes with `scanned`; the recording dialog after it closes with `sent`. */
function scanning(scanned: PmScannedEquipment | undefined, sent: boolean | undefined) {
  return vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
    (component) =>
      ({
        afterClosed: () => of(component === PmScanDialog ? scanned : sent),
      }) as MatDialogRef<unknown, unknown>,
  );
}

/** «اسکن QR تجهیز», a scan of `equipmentId` and a recording that sent something. */
function recordAfterScan(root: Element, tasks: readonly AppDailyPmTask[], equipmentId: string) {
  const open = scanning(scannedOf(tasks, equipmentId), true);
  scanButton(root)[0].click();
  TestBed.inject(ApplicationRef).tick();
  return open;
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

    it('keeps the counts together after the name, for the end edge', async () => {
      const { root } = await loaded(TASKS);
      const head = panel(root, 'اکسترودر 1')!.querySelector('.equipment-tasks__head')!;
      const sums = head.querySelector(':scope > .equipment-tasks__sums')!;

      expect(sums).not.toBeNull();
      expect(head.querySelector(':scope > .equipment-tasks__title')!.nextElementSibling).toBe(sums);
      expect(Array.from(sums.children).map((child) => child.className.split(' ')[0])).toEqual([
        'equipment-tasks__count',
        'equipment-tasks__overdue',
      ]);
      expect(texts([head])).toEqual(['اکسترودر 1 ۲ فعالیت برای انجام ۱ عقب افتاده']);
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

      recordAfterScan(root, MIXED, 'e2');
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

      recordAfterScan(root, MIXED, 'e4');
      httpMock
        .expectOne({ method: 'GET', url: URL })
        .flush(MIXED.filter((task) => task.planItemId !== 'm5'));
      await fixture.whenStable();

      expect(titles(root)).not.toContain('کشش 4');
      expect(openNames(root)).toEqual(['کشش 2']);
    });

    it('keeps it open through a failed re-read', async () => {
      const { fixture, httpMock, root } = await opened(MIXED, 'کشش 2');

      recordAfterScan(root, MIXED, 'e2');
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
      expect(texts(table.querySelectorAll('thead th'))).toEqual([
        'فعالیت',
        'موعد',
        'وضعیت',
        'روزهای تاخیر',
      ]);
    }
  });

  it('heads the table with the activity, due date, status and days overdue', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');

    expect(texts(root.querySelectorAll('thead th'))).toEqual([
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
      headers: [false, true, false, true],
      cells: [false, true, false, true],
    });
  });

  it('shows each task with its Jalali due date, status and days overdue in Persian digits', async () => {
    const { root } = await opened(TASKS, 'اکسترودر 1');
    const rows = root.querySelectorAll('tbody tr.mat-mdc-row');

    expect(texts(rows[0].querySelectorAll('td'))).toEqual([
      'تعویض روغن',
      '۱۴۰۵/۰۷/۱۵',
      'سررسیده',
      '۰',
    ]);
    expect(texts(rows[1].querySelectorAll('td'))).toEqual([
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

  it('offers no «ثبت انجام» on the daily list', async () => {
    const { root } = await opened(GROUPED, 'اکسترودر 1', 'کشش 2');

    const named = Array.from(root.querySelectorAll('button')).map(
      (button) => `${button.textContent ?? ''} ${button.getAttribute('aria-label') ?? ''}`,
    );
    expect(named.filter((name) => name.includes('ثبت انجام'))).toEqual([]);
    expect(texts(root.querySelectorAll('thead th'))).not.toContain('عملیات');
  });

  it('has exactly one «اسکن QR تجهیز» button', async () => {
    const { root } = await opened(GROUPED, 'اکسترودر 1');

    expect(scanButton(root)).toHaveLength(1);
  });

  // The structure `styles/_pinned-actions.scss` and the page header pin on a phone: a page column
  // that is the query container, and the scan button inside its one pinned bar.
  it('puts the scan button in the pinned scan bar', async () => {
    const { root } = await loaded();

    const bar = scanButton(root)[0].closest('.pinned-actions__bar');
    expect(bar).not.toBeNull();
    expect(bar?.closest('.page')?.classList).toContain('pinned-actions');
  });

  describe('after a scan', () => {
    const recordingData = (open: ReturnType<typeof scanning>, call: number) =>
      open.mock.calls[call][1]?.data as PmRecordingDialogData;

    it('opens the recording dialog for the scanned equipment, focus to return to «اسکن QR تجهیز»', async () => {
      const { fixture, root } = await loaded(MIXED);
      const open = scanning(scannedOf(MIXED, 'e2'), false);

      scanButton(root)[0].click();
      await fixture.whenStable();

      expect(open.mock.calls.map(([component]) => component)).toEqual([
        PmScanDialog,
        PmRecordingDialog,
      ]);
      expect(recordingData(open, 1).equipment).toEqual({ id: 'e2', name: 'کشش 2' });
      expect(recordingData(open, 1).tasks.map((task) => task.planItemId)).toEqual(['m2', 'm3']);
      expect(open.mock.calls[1][1]).toEqual(
        expect.objectContaining({ restoreFocus: scanButton(root)[0], disableClose: true }),
      );
    });

    it('re-reads the list once the recording dialog closes having sent something', async () => {
      const { fixture, httpMock, root } = await loaded(MIXED);

      recordAfterScan(root, MIXED, 'e2');
      httpMock.expectOne({ method: 'GET', url: URL }).flush(MIXED);
      await fixture.whenStable();
    });

    it('reads nothing again when nothing was sent, or the scan was cancelled', async () => {
      const { fixture, httpMock, root } = await loaded(MIXED);

      scanning(scannedOf(MIXED, 'e2'), false);
      scanButton(root)[0].click();
      await fixture.whenStable();
      vi.restoreAllMocks();
      const open = scanning(undefined, undefined);
      scanButton(root)[0].click();
      await fixture.whenStable();

      expect(open).toHaveBeenCalledTimes(1);
      httpMock.expectNone({ method: 'GET', url: URL });
    });

    // Review focus 4: a retired or unknown equipment, or one with nothing due, has no rows today.
    it('shows nothing-due for an equipment without rows, and opens no recording dialog', async () => {
      const { fixture, httpMock, root } = await loaded(MIXED);
      const open = scanning({ id: 'e9', name: '', tasks: [] }, undefined);

      scanButton(root)[0].click();
      await fixture.whenStable();

      expect(open.mock.calls.map(([component]) => component)).toEqual([PmScanDialog]);
      expect(texts(root.querySelectorAll('[role="status"]'))).toContain(
        'برای این تجهیز کار سررسیده یا عقب افتاده ای نیست',
      );
      httpMock.expectNone({ method: 'GET', url: URL });

      // The next scan starts without it.
      open.mockRestore();
      scanning(undefined, undefined);
      scanButton(root)[0].click();
      await fixture.whenStable();
      expect(root.textContent).not.toContain('برای این تجهیز کار سررسیده یا عقب افتاده ای نیست');
    });

    it('keeps each equipment’s checklist on the page, so scanning it again finds it as it was left', async () => {
      const { fixture, root } = await loaded(MIXED);
      const scanThe = async (equipmentId: string) => {
        const open = scanning(scannedOf(MIXED, equipmentId), false);
        scanButton(root)[0].click();
        await fixture.whenStable();
        const { checklist } = recordingData(open, 1);
        open.mockRestore();
        return checklist;
      };

      const first = await scanThe('e2');
      const other = await scanThe('e4');
      const again = await scanThe('e2');

      expect(again).toBe(first);
      expect(other).not.toBe(first);
    });
  });

  // The PM inspector's home shortcut «اسکن QR تجهیز» lands here with `?scan=true`.
  describe('arriving with ?scan=true', () => {
    function arrive(scan: string | undefined) {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
      });
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(DailyPmSchedulePage);
      if (scan !== undefined) {
        fixture.componentRef.setInput('scan', scan);
      }
      TestBed.inject(ApplicationRef).tick();
      TestBed.inject(HttpTestingController).expectOne({ method: 'GET', url: URL }).flush(TASKS);
      return { fixture, open, navigate };
    }

    it('starts a scan from ?scan=true and drops the parameter', async () => {
      const { fixture, open, navigate } = arrive('true');
      await fixture.whenStable();
      TestBed.inject(ApplicationRef).tick();
      await fixture.whenStable();

      expect(open.mock.calls.map(([component]) => component)).toEqual([PmScanDialog]);
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { scan: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        }),
      );
    });

    it('starts nothing without it', async () => {
      const { fixture, open, navigate } = arrive(undefined);
      await fixture.whenStable();

      expect(open).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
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
