import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TemporaryRegistrationSection } from './temporary-registration-section';
import { render, Rendered, settle, squeeze } from './testing/render';

const READ = { method: 'GET', url: '/api/temporary-product-registration' };
const SAVE = { method: 'PUT', url: '/api/temporary-product-registration' };

const toggle = ({ root }: Rendered) => root.querySelector<HTMLButtonElement>('[role="switch"]');
const savedState = (rendered: Rendered) => toggle(rendered)?.getAttribute('aria-checked');

async function setUp(enabled: boolean): Promise<Rendered> {
  const rendered = render(TemporaryRegistrationSection);
  TestBed.inject(ApplicationRef).tick();
  rendered.httpMock.expectOne(READ).flush({ enabled });
  await rendered.fixture.whenStable();
  return rendered;
}

/** Presses the switch; answers the PUT it sends. */
async function pressSwitch(rendered: Rendered) {
  toggle(rendered)?.click();
  await settle();
  return rendered.httpMock.expectOne(SAVE);
}

describe('TemporaryRegistrationSection', () => {
  it('is a region named like its one switch, showing the saved state in words too', async () => {
    const rendered = await setUp(true);
    const { root } = rendered;

    const region = root.querySelector('section');
    const heading = root.querySelector(`#${region?.getAttribute('aria-labelledby')}`);
    expect(squeeze(heading?.textContent)).toBe('ثبت محصول موقت');
    expect(root.querySelectorAll('[role="switch"]')).toHaveLength(1);
    expect(toggle(rendered)?.getAttribute('aria-label')).toBe('ثبت محصول موقت');
    expect(savedState(rendered)).toBe('true');
    expect(squeeze(root.querySelector('.switch__state')?.textContent)).toBe('فعال');
  });

  it('has no switch to press until the state is known', async () => {
    const rendered = render(TemporaryRegistrationSection);
    TestBed.inject(ApplicationRef).tick();

    expect(toggle(rendered)).toBeNull();
    // Its row is there already, so the lists below don't move when the switch is drawn.
    expect(rendered.root.querySelector('.switch')).not.toBeNull();
    rendered.httpMock.expectOne(READ).flush({ enabled: false });
    await rendered.fixture.whenStable();
    expect(savedState(rendered)).toBe('false');
  });

  it.each([
    [false, true],
    [true, false],
  ])('switches %s to %s once the API has answered, not before', async (before, after) => {
    const rendered = await setUp(before);

    const request = await pressSwitch(rendered);
    expect(request.request.body).toEqual({ enabled: after });
    expect(savedState(rendered)).toBe(String(before));
    request.flush({ enabled: after });
    await settle();
    await rendered.fixture.whenStable();

    expect(savedState(rendered)).toBe(String(after));
    expect(rendered.alert()).toBe('');
  });

  it('sends nothing more while a change is on its way, and keeps the focus', async () => {
    const rendered = await setUp(false);
    toggle(rendered)?.focus();
    const request = await pressSwitch(rendered);

    toggle(rendered)?.click();
    await settle();

    rendered.httpMock.expectNone(SAVE);
    expect(toggle(rendered)?.disabled).toBe(false);
    expect(toggle(rendered)?.getAttribute('aria-disabled')).toBe('true');
    request.flush({ enabled: true });
  });

  it('stays at the saved state and says so when the change failed, until it succeeds', async () => {
    const rendered = await setUp(false);

    (await pressSwitch(rendered)).error(new ProgressEvent('error'));
    await settle();
    await rendered.fixture.whenStable();
    expect(savedState(rendered)).toBe('false');
    expect(rendered.alert()).toContain('وضعیت ثبت محصول موقت تغییر نکرد.');

    (await pressSwitch(rendered)).flush({ enabled: true });
    await settle();
    await rendered.fixture.whenStable();
    expect(savedState(rendered)).toBe('true');
    expect(rendered.alert()).toBe('');
  });

  it('offers another try when the state could not be read', async () => {
    const rendered = render(TemporaryRegistrationSection);
    TestBed.inject(ApplicationRef).tick();
    rendered.httpMock.expectOne(READ).error(new ProgressEvent('error'));
    await rendered.fixture.whenStable();
    expect(rendered.alert()).toContain('وضعیت ثبت محصول موقت بارگذاری نشد.');

    await rendered.press('تلاش دوباره');
    TestBed.inject(ApplicationRef).tick();
    rendered.httpMock.expectOne(READ).flush({ enabled: true });
    await rendered.fixture.whenStable();

    expect(savedState(rendered)).toBe('true');
    expect(rendered.alert()).toBe('');
  });
});
