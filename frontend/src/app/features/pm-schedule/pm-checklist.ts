import { signal } from '@angular/core';

/** One row of the recording dialog's checklist, as its controls hold it. */
export interface PmChecklistRow {
  readonly planItemId: string;
  readonly ticked: boolean;
  /** As typed; blank is not sent. */
  readonly notes: string;
  /** As typed (`operating-hours.ts` reads it); `''` sends none. */
  readonly operatingHours: string;
}

const unticked = (planItemId: string): PmChecklistRow => ({
  planItemId,
  ticked: false,
  notes: '',
  operatingHours: '',
});

const sameRows = (a: readonly PmChecklistRow[], b: readonly PmChecklistRow[]): boolean =>
  a.length === b.length &&
  a.every(
    (row, index) =>
      row.planItemId === b[index].planItemId &&
      row.notes === b[index].notes &&
      row.operatingHours === b[index].operatingHours,
  );

/**
 * One equipment's checklist on `/pm-schedule/daily` (issue #161), held by the page for as long as it
 * is open and shown in the recording dialog each scan of that equipment opens: one row per due or
 * overdue occurrence offered, which are ticked, and the notes and operating hours written beside
 * each ticked one. `rows` is the recording dialog's signal-form model; unticking drops a row's notes
 * and hours with its tick.
 *
 * It also holds a **pending submission** — one sent whose answer never came, so some of its items
 * may be recorded already. While exactly the same rows stay ticked with the same notes and hours,
 * `pendingSubmissionId` offers its id again, so sending them again records nothing twice. Any change
 * to what is ticked or written means a new submission. (QC's `QcChecklist` is the precedent.)
 */
export class PmChecklist {
  readonly rows = signal<PmChecklistRow[]>([]);
  private readonly held = signal<
    { readonly submissionId: string; readonly rows: readonly PmChecklistRow[] } | undefined
  >(undefined);

  /**
   * The rows for what is offered now, in its order: an item already listed keeps its tick and what
   * was written, a new one starts unticked, and one no longer offered (recorded, say) is dropped.
   */
  offer(planItemIds: readonly string[]): void {
    const current = new Map(this.rows().map((row) => [row.planItemId, row]));
    this.rows.set(planItemIds.map((id) => current.get(id) ?? unticked(id)));
  }

  isTicked(planItemId: string): boolean {
    return this.rows().some((row) => row.planItemId === planItemId && row.ticked);
  }

  tick(planItemId: string, ticked: boolean): void {
    this.rows.update((rows) =>
      rows.map((row) =>
        row.planItemId !== planItemId || row.ticked === ticked
          ? row
          : ticked
            ? { ...row, ticked }
            : unticked(planItemId),
      ),
    );
  }

  /** The ticked rows, in their order. */
  ticked(): PmChecklistRow[] {
    return this.rows().filter((row) => row.ticked);
  }

  /** Unticks the given items and forgets what was written for them — the ones a submission recorded. */
  clear(planItemIds: readonly string[]): void {
    const recorded = new Set(planItemIds);
    this.rows.update((rows) =>
      rows.map((row) => (recorded.has(row.planItemId) ? unticked(row.planItemId) : row)),
    );
  }

  /** Keeps a submission sent for what is ticked now, its answer unknown. */
  hold(submissionId: string): void {
    this.held.set({ submissionId, rows: this.ticked() });
  }

  /** Every item of it got an answer (or the whole of it was refused): the next sending is new. */
  release(): void {
    this.held.set(undefined);
  }

  /** The pending submission's id, if it was sent for exactly what is ticked and written now. */
  pendingSubmissionId(): string | undefined {
    const held = this.held();
    return held !== undefined && sameRows(held.rows, this.ticked()) ? held.submissionId : undefined;
  }
}
