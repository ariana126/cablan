import { signal } from '@angular/core';

import { QcActivityToRecord } from '../../core/qc/qc-inspections-gateway';
import { QcResult } from '../../core/qc/qc-result';

/** A submission's identity: the id the API deduplicates on, and the tracking number it was sent with. */
export interface QcPendingSubmission {
  readonly submissionId: string;
  readonly trackingNumber: string;
}

interface HeldSubmission extends QcPendingSubmission {
  /** The activities, results and notes it was sent for. */
  readonly activities: readonly QcActivityToRecord[];
}

interface Choice {
  readonly result: QcResult;
  /** Always `''` unless the result is `issue`. */
  readonly notes: string;
}

/**
 * One equipment's checklist on `/qc-inspection`, held by the page for as long as it is open and shown
 * in the recording dialog a scan opens: the result chosen for each activity, and the notes describing
 * each issue. An activity without a choice was not checked. Changing away from an issue drops its
 * notes.
 *
 * It also holds a **pending submission** — one sent whose answer never came, so some of its
 * activities may be recorded already. While the same activities keep the same results and notes,
 * `pendingSubmission` offers it again, so sending them again reuses its id and the API records
 * nothing twice. Any change to them drops it: what is sent next is a new submission.
 */
export class QcChecklist {
  /** Chosen activity id → its choice. */
  private readonly choices = signal<ReadonlyMap<string, Choice>>(new Map());
  private readonly held = signal<HeldSubmission | undefined>(undefined);

  choiceOf(activityId: string): QcResult | null {
    return this.choices().get(activityId)?.result ?? null;
  }

  notesOf(activityId: string): string {
    return this.choices().get(activityId)?.notes ?? '';
  }

  /** `null` is «not checked». */
  choose(activityId: string, choice: QcResult | null): void {
    if (this.choiceOf(activityId) === choice) {
      return;
    }
    this.choices.update((choices) => {
      const next = new Map(choices);
      if (choice === null) {
        next.delete(activityId);
      } else {
        next.set(activityId, { result: choice, notes: '' });
      }
      return next;
    });
    this.release();
  }

  /** Only an issue has notes; writing beside anything else changes nothing. */
  writeNotes(activityId: string, notes: string): void {
    if (this.choiceOf(activityId) !== 'issue' || this.notesOf(activityId) === notes) {
      return;
    }
    this.choices.update((choices) => new Map(choices).set(activityId, { result: 'issue', notes }));
    this.release();
  }

  /** The chosen activities among those `offered` now, in their order — one no longer offered is left out. */
  chosenAmong(offered: readonly string[]): QcActivityToRecord[] {
    const choices = this.choices();
    return offered.flatMap((activityId) => {
      const choice = choices.get(activityId);
      return choice === undefined ? [] : [{ activityId, ...choice }];
    });
  }

  /** The issues among those `offered` now that are not described yet. */
  blankIssuesAmong(offered: readonly string[]): string[] {
    return this.chosenAmong(offered)
      .filter(({ result, notes }) => result === 'issue' && notes.trim() === '')
      .map(({ activityId }) => activityId);
  }

  /** Forgets the choices of the given activities — the ones a submission recorded. */
  clear(activityIds: readonly string[]): void {
    const chosen = activityIds.filter((activityId) => this.choiceOf(activityId) !== null);
    if (chosen.length === 0) {
      return;
    }
    this.choices.update((choices) => {
      const next = new Map(choices);
      chosen.forEach((activityId) => next.delete(activityId));
      return next;
    });
    this.release();
  }

  /** Keeps a submission sent for what is chosen among `offered` now, its answer unknown. */
  hold(submission: QcPendingSubmission, offered: readonly string[]): void {
    this.held.set({
      submissionId: submission.submissionId,
      trackingNumber: submission.trackingNumber,
      activities: this.chosenAmong(offered),
    });
  }

  /** Every activity of it got an answer (or nothing was recorded): the next sending is new. */
  release(): void {
    this.held.set(undefined);
  }

  /** The pending submission, if it was sent for exactly what is chosen among `offered` now. */
  pendingSubmission(offered: readonly string[]): QcPendingSubmission | undefined {
    const held = this.held();
    if (held === undefined || !sameActivities(held.activities, this.chosenAmong(offered))) {
      return undefined;
    }
    return { submissionId: held.submissionId, trackingNumber: held.trackingNumber };
  }
}

function sameActivities(
  a: readonly QcActivityToRecord[],
  b: readonly QcActivityToRecord[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (each, index) =>
        each.activityId === b[index].activityId &&
        each.result === b[index].result &&
        each.notes === b[index].notes,
    )
  );
}
