import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CameraFailure,
  CameraUnavailableError,
  QrCameraScanner,
} from '../../core/qc/qr-camera-scanner';
import { NOTHING_DUE, PmScanDialog } from './pm-scan-dialog';

const ID = '550e8400-e29b-41d4-a716-446655440000';
const OTHER = '550e8400-e29b-41d4-a716-446655440001';
const DAILY = { method: 'GET', url: '/api/pm-schedule/daily' };

const task = (equipmentId: string, equipmentName: string, planItemId: string) => ({
  equipmentId,
  equipmentName,
  planItemId,
  activityId: `a-${planItemId}`,
  activityName: `فعالیت ${planItemId}`,
  activitySpecialty: 'mechanical',
  dueDate: '2026-09-23',
  status: 'due',
  daysOverdue: 0,
});

/** Today's list: two items of the scanned equipment — the later one overdue — around another's. */
const TODAY = [
  task(ID, 'اکسترودر 1', 'p1'),
  task(OTHER, 'اکسترودر 2', 'p2'),
  { ...task(ID, 'اکسترودر 1', 'p3'), status: 'overdue', daysOverdue: 4 },
];

/** A camera that decodes whatever the spec shows it. */
class FakeCamera {
  readonly stop = vi.fn();
  private onText: ((text: string) => void) | undefined;
  failure: CameraFailure | undefined;
  starts = 0;

  start(_video: HTMLVideoElement, onText: (text: string) => void) {
    this.starts += 1;
    if (this.failure !== undefined) {
      return Promise.reject(new CameraUnavailableError(this.failure));
    }
    this.onText = onText;
    return Promise.resolve({ stop: this.stop });
  }

  show(text: string): void {
    this.onText?.(text);
  }
}

async function setUp(failure?: CameraFailure) {
  const camera = new FakeCamera();
  camera.failure = failure;
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: QrCameraScanner, useValue: camera },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PmScanDialog);
  await fixture.whenStable();
  await vi.waitFor(() => expect(camera.starts).toBe(1));
  await fixture.whenStable();
  return {
    camera,
    close,
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

const alertText = (root: HTMLElement) => root.querySelector('[role="alert"]')?.textContent ?? '';
const buttonNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.trim() === name);

describe('PmScanDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('opens the camera as it opens, under «اسکن QR تجهیز»', async () => {
    const { root } = await setUp();

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('اسکن QR تجهیز');
    expect(root.querySelector('video')).not.toBeNull();
  });

  it('opens the recording dialog with only the scanned equipment’s rows, overdue first', async () => {
    const { camera, close, fixture, httpMock } = await setUp();

    camera.show(`CABLAN-EQ:${ID}`);
    camera.show(`CABLAN-EQ:${ID}`);
    httpMock.expectOne(DAILY).flush(TODAY);
    await fixture.whenStable();

    expect(camera.stop).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({
      id: ID,
      name: 'اکسترودر 1',
      tasks: [
        expect.objectContaining({ planItemId: 'p3', equipmentId: ID }),
        expect.objectContaining({ planItemId: 'p1', equipmentId: ID }),
      ],
    });
  });

  // Review focus 4: a retired or unknown equipment, or one with nothing due, has no rows today.
  // The page says it (`DailyPmSchedulePage`); no recording dialog follows.
  it('closes with no rows for an equipment with nothing due', async () => {
    const { camera, close, fixture, httpMock } = await setUp();

    camera.show(`CABLAN-EQ:${ID}`);
    httpMock.expectOne(DAILY).flush([task(OTHER, 'اکسترودر 2', 'p2')]);
    await fixture.whenStable();

    expect(NOTHING_DUE).toBe('برای این تجهیز کار سررسیده یا عقب افتاده ای نیست');
    expect(close).toHaveBeenCalledWith({ id: ID, name: '', tasks: [] });
  });

  it('keeps the scan dialog open on a foreign code', async () => {
    const { camera, close, fixture, root } = await setUp();

    camera.show('https://example.com');
    await fixture.whenStable();

    expect(alertText(root)).toContain('QR نامعتبر است');
    expect(camera.stop).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('says so when the list cannot be read, and offers to scan again', async () => {
    const { camera, close, fixture, httpMock, root } = await setUp();

    camera.show(`CABLAN-EQ:${ID}`);
    httpMock.expectOne(DAILY).flush({}, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(alertText(root)).toContain('برنامهٔ امروز بارگذاری نشد.');
    expect(close).not.toHaveBeenCalled();

    buttonNamed(root, 'اسکن دوباره')?.click();
    await vi.waitFor(() => expect(camera.starts).toBe(2));
  });

  it('says why when there is no camera to scan with', async () => {
    const { root } = await setUp('denied');

    expect(alertText(root)).toContain('اجازهٔ دسترسی به دوربین داده نشد.');
  });
});
