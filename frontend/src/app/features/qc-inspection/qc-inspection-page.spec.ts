import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QrCameraScanner } from '../../core/qc/qr-camera-scanner';
import { QcInspectionPage } from './qc-inspection-page';
import { chosen } from './testing/activity-choice';
import { QcRecordingDialog, QcRecordingDialogData } from './qc-recording-dialog';
import { QcScanDialog } from './qc-scan-dialog';

const LIST = { method: 'GET', url: '/api/qc-inspections' };

/** The browser's clock in these specs: 1405/07/01 08:00 on Tehran's clock. */
const AT = Date.parse('2026-09-23T04:30:00Z');
const MIN = 60_000;
const H = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();

const EQUIPMENT = [
  {
    id: 'e1',
    name: 'اکسترودر 1',
    retired: false,
    activities: [
      {
        activityId: 'q1',
        activityName: 'بازرسی ابعادی',
        lastPerformedAt: iso(AT - 2 * H - 30 * MIN),
      },
      {
        activityId: 'q2',
        activityName: 'بازرسی ظاهری',
        lastPerformedAt: iso(AT - 4 * H - 30 * MIN),
      },
    ],
  },
  {
    id: 'e2',
    name: 'اکسترودر 2',
    retired: false,
    activities: [{ activityId: 'q1', activityName: 'بازرسی ابعادی', lastPerformedAt: null }],
  },
];

function render() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(QcInspectionPage);
  TestBed.inject(ApplicationRef).tick();
  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

async function loaded(list: object = EQUIPMENT) {
  const context = render();
  context.httpMock.expectOne(LIST).flush(list);
  await context.fixture.whenStable();
  return context;
}

const texts = (elements: Iterable<Element>): string[] =>
  Array.from(elements).map((element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '');

const titleOf = (candidate: Element): string =>
  texts([candidate.querySelector('.qc-equipment__title')!])[0];

/** Every equipment's name, in the page's order. */
const titles = (root: Element): string[] =>
  Array.from(root.querySelectorAll('mat-expansion-panel')).map(titleOf);

/** The panel of one equipment, found by its name. */
const panel = (root: Element, name: string): Element | undefined =>
  Array.from(root.querySelectorAll('mat-expansion-panel')).find(
    (candidate) => titleOf(candidate) === name,
  );

/** What an equipment's card says of its last visit. */
const lastVisitOf = (root: Element, name: string): string =>
  texts([panel(root, name)!.querySelector('.qc-equipment__last-visit')!])[0];

/** Clicks an equipment's header, opening or closing it. */
async function toggle(
  context: { fixture: { whenStable(): Promise<unknown> }; root: Element },
  name: string,
): Promise<void> {
  panel(context.root, name)!.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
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

/** The table inside an equipment's panel: its headers and its rows' cells. */
function tableOf(root: HTMLElement, name: string) {
  const table = panel(root, name)?.querySelector('table');
  return {
    headers: texts(table?.querySelectorAll('thead th') ?? []),
    rows: Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
      texts(row.querySelectorAll('td')),
    ),
  };
}

const scanButton = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'اسکن QR تجهیز',
  );

describe('QcInspectionPage', () => {
  // `setInterval` too, so the page's minute tick can be moved on; nothing else Angular waits on.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: AT });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.useRealTimers();
  });

  it('is headed «بازرسی حین تولید», with «اسکن QR تجهیز» its action', async () => {
    const { root } = await loaded();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('بازرسی حین تولید');
    expect(scanButton(root)).toBeDefined();
  });

  it('has exactly one «اسکن QR تجهیز» button', async () => {
    const { root } = await loaded();

    const named = Array.from(root.querySelectorAll('button')).filter(
      (button) => button.textContent?.trim() === 'اسکن QR تجهیز',
    );
    expect(named).toHaveLength(1);
  });

  // The structure `styles/_pinned-actions.scss` and the page header pin on a phone: a page column
  // that is the query container, and the scan button inside its one pinned bar.
  it('puts the scan button in the pinned scan bar, on a page column that pins it', async () => {
    const { root } = await loaded();

    const bar = scanButton(root)?.closest('.qc-inspection__scan-bar');
    expect(bar?.classList).toContain('pinned-actions__bar');
    expect(bar?.closest('.page')?.classList).toContain('pinned-actions');
  });

  it('shows a progress bar until the list is in, and none after', async () => {
    const { fixture, httpMock, root } = render();
    TestBed.inject(ApplicationRef).tick();
    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();

    httpMock.expectOne(LIST).flush(EQUIPMENT);
    await fixture.whenStable();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('opens as a closed list of equipment', async () => {
    const { root } = await loaded();

    expect(titles(root)).toEqual(['اکسترودر 1', 'اکسترودر 2']);
    expect(openNames(root)).toEqual([]);
    expect(root.querySelector('table')).toBeNull();
  });

  it('lets several equipment be open at once, in one accordion', async () => {
    const { root } = await loaded();

    const accordion = root.querySelector('mat-accordion.qc-equipment-list');
    expect(accordion?.querySelectorAll('mat-expansion-panel')).toHaveLength(2);
  });

  it('shows the time since the last visit on each card', async () => {
    const { root } = await loaded();

    expect(lastVisitOf(root, 'اکسترودر 1')).toBe('۲ ساعت پیش');
    expect(
      panel(root, 'اکسترودر 1')!.querySelector('.qc-equipment__last-visit mat-icon'),
    ).not.toBeNull();
    expect(lastVisitOf(root, 'اکسترودر 2')).toBe('بدون بازدید');
  });

  it('shows an equipment’s activities on a click, and hides them on another', async () => {
    const context = await loaded();

    await toggle(context, 'اکسترودر 1');
    expect(openNames(context.root)).toEqual(['اکسترودر 1']);
    expect(context.root.querySelectorAll('table')).toHaveLength(1);

    await toggle(context, 'اکسترودر 1');
    expect(openNames(context.root)).toEqual([]);
  });

  it('keeps several open at once', async () => {
    const context = await loaded();

    await toggle(context, 'اکسترودر 1');
    await toggle(context, 'اکسترودر 2');

    expect(openNames(context.root)).toEqual(['اکسترودر 1', 'اکسترودر 2']);
  });

  it('writes each last execution as time ago, or «بدون سابقه»', async () => {
    const context = await loaded();

    await toggle(context, 'اکسترودر 1');
    expect(tableOf(context.root, 'اکسترودر 1')).toEqual({
      headers: ['فعالیت', 'آخرین انجام'],
      rows: [
        ['بازرسی ابعادی', '۲ ساعت پیش'],
        ['بازرسی ظاهری', '۴ ساعت پیش'],
      ],
    });

    await toggle(context, 'اکسترودر 2');
    expect(tableOf(context.root, 'اکسترودر 2').rows).toEqual([['بازرسی ابعادی', 'بدون سابقه']]);
  });

  it('moves the times on every minute', async () => {
    const context = await loaded();
    await toggle(context, 'اکسترودر 1');

    vi.advanceTimersByTime(60 * MIN);
    await context.fixture.whenStable();

    expect(lastVisitOf(context.root, 'اکسترودر 1')).toBe('۳ ساعت پیش');
    expect(tableOf(context.root, 'اکسترودر 1').rows[0]).toEqual(['بازرسی ابعادی', '۳ ساعت پیش']);
  });

  it('says so when no equipment has an activity to inspect', async () => {
    const { root } = await loaded([]);

    expect(root.textContent).toContain('هیچ تجهیز فعالی فعالیت QC تخصیص‌یافته ندارد.');
    expect(root.textContent).toContain(
      'فعالیت‌های QC در «کنترل کیفیت حین تولید › پرونده QC تجهیزات» به تجهیزات تخصیص داده می‌شوند.',
    );
  });

  it('only shows each equipment’s activities: no choices, no notes, no «ثبت انجام» without a scan', async () => {
    const context = await loaded();
    await toggle(context, 'اکسترودر 1');
    await toggle(context, 'اکسترودر 2');

    expect(context.root.querySelector('input, textarea, mat-button-toggle-group')).toBeNull();
    expect(
      Array.from(context.root.querySelectorAll('button')).map((each) => each.textContent?.trim()),
    ).not.toContain('ثبت انجام');
  });

  describe('after a scan', () => {
    /** The scan closes with `scanned`; the recording dialog after it closes with `recorded`. */
    function scanning(scanned: object | undefined, recorded: boolean | undefined) {
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
        (component) =>
          ({
            afterClosed: () => of(component === QcScanDialog ? scanned : recorded),
          }) as MatDialogRef<unknown, unknown>,
      );
      return open;
    }

    const recordingData = (open: ReturnType<typeof scanning>, call: number) =>
      open.mock.calls[call][1]?.data as QcRecordingDialogData;

    it('opens the recording dialog for the scanned equipment, focus to return to «اسکن QR تجهیز»', async () => {
      const { fixture, root } = await loaded();
      const open = scanning(EQUIPMENT[1], false);

      scanButton(root)?.click();
      await fixture.whenStable();

      expect(open.mock.calls.map(([component]) => component)).toEqual([
        QcScanDialog,
        QcRecordingDialog,
      ]);
      expect(recordingData(open, 1).equipment).toEqual(EQUIPMENT[1]);
      expect(open.mock.calls[1][1]).toEqual(
        expect.objectContaining({ restoreFocus: scanButton(root), disableClose: true }),
      );
    });

    it('re-reads the list once the recording dialog closes having sent something', async () => {
      const { fixture, httpMock, root } = await loaded();
      scanning(EQUIPMENT[0], true);

      scanButton(root)?.click();
      TestBed.inject(ApplicationRef).tick();

      httpMock.expectOne(LIST).flush(EQUIPMENT);
      await fixture.whenStable();
    });

    it('keeps the equipment open after a recording, its card saying «همین الان»', async () => {
      const context = await loaded();
      await toggle(context, 'اکسترودر 1');
      scanning(EQUIPMENT[0], true);

      scanButton(context.root)?.click();
      TestBed.inject(ApplicationRef).tick();
      const recorded = {
        ...EQUIPMENT[0],
        activities: [
          { ...EQUIPMENT[0].activities[0], lastPerformedAt: iso(Date.now()) },
          EQUIPMENT[0].activities[1],
        ],
      };
      context.httpMock.expectOne(LIST).flush([recorded, EQUIPMENT[1]]);
      await context.fixture.whenStable();

      expect(openNames(context.root)).toEqual(['اکسترودر 1']);
      expect(lastVisitOf(context.root, 'اکسترودر 1')).toBe('همین الان');
    });

    it('keeps it open through a failed re-read', async () => {
      const context = await loaded();
      await toggle(context, 'اکسترودر 1');
      scanning(EQUIPMENT[0], true);

      scanButton(context.root)?.click();
      TestBed.inject(ApplicationRef).tick();
      context.httpMock
        .expectOne(LIST)
        .flush({ title: 'Boom' }, { status: 500, statusText: 'Server Error' });
      await context.fixture.whenStable();
      Array.from(context.root.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.trim() === 'تلاش دوباره')!
        .click();
      TestBed.inject(ApplicationRef).tick();
      context.httpMock.expectOne(LIST).flush(EQUIPMENT);
      await context.fixture.whenStable();

      expect(openNames(context.root)).toEqual(['اکسترودر 1']);
    });

    it('reads nothing again when nothing was sent', async () => {
      const { fixture, httpMock, root } = await loaded();
      scanning(EQUIPMENT[0], false);

      scanButton(root)?.click();
      await fixture.whenStable();

      httpMock.expectNone(LIST);
    });

    it('keeps each equipment’s checklist on the page, so scanning it again finds it as it was left', async () => {
      const { fixture, root } = await loaded();
      const scanThe = async (equipment: object) => {
        const open = scanning(equipment, false);
        scanButton(root)?.click();
        await fixture.whenStable();
        const { checklist } = recordingData(open, 1);
        open.mockRestore();
        return checklist;
      };

      const first = await scanThe(EQUIPMENT[0]);
      const other = await scanThe(EQUIPMENT[1]);
      const again = await scanThe(EQUIPMENT[0]);

      expect(again).toBe(first);
      expect(other).not.toBe(first);
    });

    it('opens nothing more when the scan is cancelled', async () => {
      const { fixture, httpMock, root } = await loaded();
      const open = scanning(undefined, undefined);

      scanButton(root)?.click();
      await fixture.whenStable();

      expect(open).toHaveBeenCalledTimes(1);
      httpMock.expectNone(LIST);
    });
  });

  describe('a scan through the camera', () => {
    const ID_1 = '550e8400-e29b-41d4-a716-446655440001';
    const ID_2 = '550e8400-e29b-41d4-a716-446655440002';
    const LIST_WITH_IDS = [
      { ...EQUIPMENT[0], id: ID_1 },
      { ...EQUIPMENT[1], id: ID_2 },
    ];

    /** A camera that decodes whatever the spec shows it. */
    class FakeCamera {
      private onText: ((text: string) => void) | undefined;

      start(_video: HTMLVideoElement, onText: (text: string) => void) {
        this.onText = onText;
        return Promise.resolve({ stop: () => undefined });
      }

      get started(): boolean {
        return this.onText !== undefined;
      }

      show(text: string): void {
        this.onText?.(text);
      }
    }

    afterEach(() =>
      document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove()),
    );

    it('offers recording for the scanned equipment only', async () => {
      const camera = new FakeCamera();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([]),
          { provide: QrCameraScanner, useValue: camera },
        ],
      });
      const fixture = TestBed.createComponent(QcInspectionPage);
      TestBed.inject(ApplicationRef).tick();
      const httpMock = TestBed.inject(HttpTestingController);
      httpMock.expectOne(LIST).flush(LIST_WITH_IDS);
      await fixture.whenStable();

      scanButton(fixture.nativeElement)?.click();
      await vi.waitFor(() => expect(camera.started).toBe(true));
      camera.show(`CABLAN-EQ:${ID_1}`);
      httpMock.expectOne(`/api/qc-inspections/${ID_1}`).flush(LIST_WITH_IDS[0]);

      const dialog = await vi.waitFor(() => {
        const found = Array.from(document.querySelectorAll('[role="dialog"]')).find(
          (each) => each.querySelector('h2')?.textContent?.trim() === 'اکسترودر 1',
        );
        expect(found?.querySelectorAll('mat-button-toggle-group').length).toBe(2);
        return found!;
      });
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
      expect(dialogs.map((each) => each.querySelector('h2')?.textContent?.trim())).toEqual([
        'اکسترودر 1',
      ]);
      expect(chosen(dialog, 'بازرسی ابعادی')).toBe('بررسی نشد');
      expect(chosen(dialog, 'بازرسی ظاهری')).toBe('بررسی نشد');
    });
  });

  // Issue #130: the home page's «اسکن QR تجهیز» shortcut lands here with `?scan=true`.
  describe('arriving with ?scan=true', () => {
    function arrive(scan: string | undefined) {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
      });
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(QcInspectionPage);
      if (scan !== undefined) {
        fixture.componentRef.setInput('scan', scan);
      }
      TestBed.inject(ApplicationRef).tick();
      TestBed.inject(HttpTestingController).expectOne(LIST).flush(EQUIPMENT);
      return { fixture, open, navigate };
    }

    it('starts the scan at once, as «اسکن QR تجهیز» does', async () => {
      const { fixture, open } = arrive('true');
      await fixture.whenStable();

      expect(open.mock.calls.map(([component]) => component)).toEqual([QcScanDialog]);
    });

    it('drops the parameter, so a reload or back does not start it again', async () => {
      const { fixture, navigate } = arrive('true');
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { scan: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        }),
      );
    });

    it('starts it once, however often the page re-renders', async () => {
      const { fixture, open } = arrive('true');
      await fixture.whenStable();
      TestBed.inject(ApplicationRef).tick();
      await fixture.whenStable();

      expect(open).toHaveBeenCalledTimes(1);
    });

    it('starts nothing without it', async () => {
      const { fixture, open, navigate } = arrive(undefined);
      await fixture.whenStable();

      expect(open).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
