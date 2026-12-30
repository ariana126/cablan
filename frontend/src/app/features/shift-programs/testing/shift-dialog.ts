import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { HttpTestingController } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatSelectHarness } from '@angular/material/select/testing';

export function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

/** Drives a shift dialog as its visitor does: fields by their label, buttons by their name. */
export class ShiftDialogDriver {
  readonly root: HTMLElement;
  readonly httpMock = TestBed.inject(HttpTestingController);
  private readonly loader: HarnessLoader;

  constructor(private readonly fixture: ComponentFixture<unknown>) {
    this.root = fixture.nativeElement as HTMLElement;
    this.loader = TestbedHarnessEnvironment.loader(fixture);
  }

  tick(): void {
    TestBed.inject(ApplicationRef).tick();
  }

  /** The cycle day named «روز N». */
  day(name: string): HTMLElement {
    return this.days().find((day) => this.nameOf(day) === name)!;
  }

  dayNames(): string[] {
    return this.days().map((day) => this.nameOf(day));
  }

  inputs(label: string, scope: ParentNode = this.root): HTMLInputElement[] {
    return [...scope.querySelectorAll('mat-form-field')]
      .filter((field) => text(field.querySelector('mat-label')) === label)
      .map((field) => field.querySelector('input')!)
      .filter((input) => input !== null);
  }

  buttons(name: string, scope: ParentNode = this.root): HTMLButtonElement[] {
    return [...scope.querySelectorAll('button')].filter(
      (button) => (button.getAttribute('aria-label') ?? text(button)) === name,
    );
  }

  /** The nth select under this label, in the whole dialog. */
  async select(label: string, position = 0): Promise<MatSelectHarness> {
    const fields = await this.loader.getAllHarnesses(
      MatFormFieldHarness.with({ floatingLabelText: label }),
    );
    return (await fields[position].getControl(MatSelectHarness))!;
  }

  async choose(label: string, option: string, position = 0): Promise<void> {
    await (await this.select(label, position)).clickOptions({ text: option });
    await this.fixture.whenStable();
  }

  async type(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await this.fixture.whenStable();
  }

  async click(button: HTMLButtonElement): Promise<void> {
    button.click();
    await this.fixture.whenStable();
  }

  /** Presses «ثبت», which may leave a request open: answer it with `answer`. */
  submit(): void {
    this.buttons('ثبت')[0].click();
    this.tick();
  }

  /** Answers the one request to `url` and gives back the body it carried. */
  async answer(
    method: string,
    url: string,
    status = 204,
    problem: object | null = null,
  ): Promise<unknown> {
    const request = this.httpMock.expectOne({ method, url });
    request.flush(problem, { status, statusText: 'x' });
    await new Promise((resolve) => setTimeout(resolve));
    await this.fixture.whenStable();
    return request.request.body;
  }

  alert(): string {
    return text(this.root.querySelector('[role="alert"]'));
  }

  errors(): string[] {
    return [...this.root.querySelectorAll('mat-error')].map(text);
  }

  private days(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('[role="group"]')];
  }

  private nameOf(group: HTMLElement): string {
    return text(this.root.querySelector(`#${group.getAttribute('aria-labelledby')}`));
  }
}
