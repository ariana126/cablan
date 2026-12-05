import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { provideNumberInputWheelGuard } from './number-input-wheel-guard';

describe('provideNumberInputWheelGuard', () => {
  let host: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideNumberInputWheelGuard()] });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    host = document.createElement('div');
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
  });

  /** An input added after the app started — the guard must cover forms it has never seen. */
  function addInput(type: string, value = '12'): HTMLInputElement {
    const input = document.createElement('input');
    input.type = type;
    input.value = value;
    host.append(input);
    return input;
  }

  function wheelOver(target: Element): WheelEvent {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 });
    target.dispatchEvent(event);
    return event;
  }

  it('lets go of a focused number field the wheel passes over, so the browser cannot step it', () => {
    const input = addInput('number');
    input.focus();

    wheelOver(input);

    expect(document.activeElement).not.toBe(input);
    expect(input.value).toBe('12');
  });

  it('never cancels the wheel, so the page or dialog behind still scrolls', () => {
    const input = addInput('number');
    input.focus();

    const event = wheelOver(input);

    expect(event.defaultPrevented).toBe(false);
  });

  it('treats a read-only number field like any other', () => {
    const input = addInput('number');
    input.readOnly = true;
    input.focus();

    wheelOver(input);

    expect(document.activeElement).not.toBe(input);
  });

  it('leaves a focused text field focused', () => {
    const input = addInput('text');
    input.focus();

    wheelOver(input);

    expect(document.activeElement).toBe(input);
  });

  it('leaves focus where it is when the wheel passes over a number field that is not focused', () => {
    const focused = addInput('text');
    const other = addInput('number');
    focused.focus();

    wheelOver(other);

    expect(document.activeElement).toBe(focused);
  });

  it('keeps a number field focused while it is typed in and stepped with the arrow keys', () => {
    const input = addInput('number');
    input.focus();

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    input.dispatchEvent(new InputEvent('input', { data: '3', bubbles: true }));

    expect(document.activeElement).toBe(input);
  });

  it('stops listening once the app is destroyed', () => {
    const input = addInput('number');
    TestBed.resetTestingModule();
    input.focus();

    wheelOver(input);

    expect(document.activeElement).toBe(input);
  });
});
