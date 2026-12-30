import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { form, FormField, maxLength, required, validate } from '@angular/forms/signals';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';

import { QC_RESULT_LABELS, QcResult } from '../../core/qc/qc-result';
import { Icon } from '../../ui/icon/icon';
import { QcChecklist } from './qc-checklist';
import { ISSUE_NOTES_REQUIRED, NOTES_MAX_LENGTH } from './server-errors';

/** The toggle group's value for an activity with no result: a toggle can't stand for `null`. */
const NOT_CHECKED = 'unchecked';

let nextId = 0;

/**
 * One activity of the checklist: its name, the choice «بررسی نشد» | «مشکلی نبود» | «ایراد داشت» in a
 * group named by it, and, under «ایراد داشت», the required «توضیحات {activity}». The choice and notes
 * live in the `checklist`. Blank notes are an error only once `refused` — a sending was asked for
 * with them — not as soon as the field is left.
 */
@Component({
  selector: 'app-qc-activity-choice',
  imports: [
    FormField,
    Icon,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="choice__name" [id]="nameId">{{ activityName() }}</span>
    <mat-button-toggle-group
      class="choice__toggles"
      hideSingleSelectionIndicator
      [attr.aria-labelledby]="nameId"
      [value]="choice() ?? notChecked"
      (change)="choose($event.value)"
    >
      @for (option of options; track option.value) {
        <mat-button-toggle class="choice__toggle" [value]="option.value">
          <span class="choice__label">
            <mat-icon
              appIcon="check"
              class="choice__check"
              [class.choice__check--chosen]="option.value === (choice() ?? notChecked)"
            />
            {{ option.label }}
          </span>
        </mat-button-toggle>
      }
    </mat-button-toggle-group>
    @if (choice() === 'issue') {
      <mat-form-field appearance="outline" class="choice__notes">
        <mat-label>توضیحات {{ activityName() }}</mat-label>
        <textarea
          matInput
          rows="2"
          [formField]="notesForm.notes"
          [errorStateMatcher]="errorWhenRefused"
          (input)="write($event)"
        ></textarea>
        @if (refused() && notesForm.notes().invalid()) {
          <mat-error>{{ notesForm.notes().errors()[0].message }}</mat-error>
        }
      </mat-form-field>
    }
  `,
  styleUrl: './qc-activity-choice.scss',
})
export class QcActivityChoice {
  readonly activityId = input.required<string>();
  readonly activityName = input.required<string>();
  readonly checklist = input.required<QcChecklist>();
  /** A sending was refused over this activity's blank notes. */
  readonly refused = input(false);

  readonly chosen = output<void>();
  /** The notes now say something. */
  readonly described = output<void>();

  protected readonly options = [
    { value: NOT_CHECKED, label: 'بررسی نشد' },
    { value: 'ok', label: QC_RESULT_LABELS.ok },
    { value: 'issue', label: QC_RESULT_LABELS.issue },
  ];
  protected readonly notChecked = NOT_CHECKED;
  protected readonly nameId = `qc-activity-choice-${nextId++}`;

  protected readonly choice = computed(() => this.checklist().choiceOf(this.activityId()));

  private readonly model = linkedSignal(() => ({
    notes: this.checklist().notesOf(this.activityId()),
  }));
  protected readonly notesForm = form(this.model, (path) => {
    required(path.notes, { message: ISSUE_NOTES_REQUIRED });
    validate(path.notes, ({ value }) =>
      value() !== '' && value().trim() === ''
        ? { kind: 'required', message: ISSUE_NOTES_REQUIRED }
        : undefined,
    );
    // Also writes `maxlength` on the textarea, so it cannot be typed past the API's limit.
    maxLength(path.notes, NOTES_MAX_LENGTH);
  });

  protected readonly errorWhenRefused: ErrorStateMatcher = {
    isErrorState: () => this.refused() && this.notesForm.notes().invalid(),
  };

  protected choose(value: QcResult | typeof NOT_CHECKED): void {
    this.checklist().choose(this.activityId(), value === NOT_CHECKED ? null : value);
    this.chosen.emit();
  }

  protected write(event: Event): void {
    const notes = (event.target as HTMLTextAreaElement).value;
    this.checklist().writeNotes(this.activityId(), notes);
    if (notes.trim() !== '') {
      this.described.emit();
    }
  }
}
