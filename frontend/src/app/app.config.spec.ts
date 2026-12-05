import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { appConfig } from './app.config';

describe('appConfig', () => {
  it('keeps the mouse wheel off every number field in the app', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const input = document.createElement('input');
    input.type = 'number';
    document.body.append(input);
    input.focus();

    input.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));

    expect(document.activeElement).not.toBe(input);
    input.remove();
  });
});
