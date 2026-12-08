import { Role } from '@framework/domain';

import { ApplyToRelatedRecords } from './apply-to-related-records';
import {
  CompositionChange,
  CompositionChangePropagator,
} from './composition-change-propagator';
import { CompositionOrderPropagator } from './composition-order-propagator';
import {
  CorrectableFields,
  CorrectionPropagator,
  RecordCorrection,
} from './correction-propagator';
import { DependentsProbe } from './dependents-probe';
import { RecordHasDependents } from './record-has-dependents.exception';
import {
  DEPENDENT_KINDS,
  DependentKind,
  DependentRecord,
  RecordDependent,
  RecordReference,
} from './record-reference';

/** An edit of a record that may be in use, as `editRecordInUse()` takes it. */
export interface EditOfRecordInUse {
  /** What the edit asked for, and whether it was granted. */
  readonly applyToRelatedRecords: ApplyToRelatedRecords;
  /** Whether the edit changes nothing but the record's correctable fields — the aggregate's answer. */
  readonly changesOnlyCorrectableFields: boolean;
  /** The record's correctable fields before the edit, and as the edit leaves them. */
  readonly before: CorrectableFields;
  readonly after: CorrectableFields;
  /**
   * Issue #122: when the edit lays the record's composition out in another
   * order and changes it no other way, the new order of component ids;
   * absent otherwise. `changesOnlyCorrectableFields` must then answer for
   * the rest of the edit, the reordering set aside.
   */
  readonly reorderedComposition?: readonly string[];
  /**
   * Issue #136: when the edit adds to, replaces in or — issue #147 —
   * removes from the record's composition, what it changes; absent
   * otherwise.
   * Like a reordering, `changesOnlyCorrectableFields` must then answer for
   * the rest of the edit, the composition change set aside. It passes only
   * as a granted correction, and is carried into every related record by
   * the `CompositionChangePropagator`s.
   */
  readonly compositionChange?: CompositionChange;
}

/**
 * An edit of a record whose every editable field is correctable (issue
 * #126's standard BOM), as `correctWithoutConfirmation()` takes it.
 */
export interface CorrectionWithoutConfirmation {
  /** The editor's current role: only the System Admin's edit passes the rule. */
  readonly editorRole: Role | null;
  readonly before: CorrectableFields;
  readonly after: CorrectableFields;
}

/**
 * The one rule of issue #94, applied the same way everywhere: a record that
 * another record directly references can be neither edited nor deleted. It
 * asks every registered `DependentsProbe` — one per module that holds
 * references — and gathers their answers per kind.
 *
 * Every edit and delete handler of a record that can be referenced calls
 * `assertNoDependents()` before it changes anything. A new feature that
 * references a record plugs in by registering a probe; nothing here changes.
 *
 * The probes are read on every call, not copied at construction, so a
 * registry filled once the application has initialised (see
 * `RecordDependenciesModule`) is seen whole. They are asked one at a time:
 * a probe may read on the write path's transaction, which must never run
 * queries concurrently.
 *
 * Issue #110 adds the System Admin's one way past the rule for an edit: a
 * granted correction of only the correctable fields, carried into every
 * related record by the `CorrectionPropagator`s, read and asked the same way
 * as the probes. `editRecordInUse()` is the one entry point, so a handler
 * cannot guard without propagating or the other way round.
 */
export class RecordDependencies {
  constructor(
    private readonly probes: Iterable<DependentsProbe>,
    private readonly propagators: Iterable<CorrectionPropagator> = [],
    private readonly orderPropagators: Iterable<CompositionOrderPropagator> = [],
    private readonly changePropagators: Iterable<CompositionChangePropagator> = [],
  ) {}

  /**
   * Every record that references `reference`, per kind, in `DEPENDENT_KINDS`
   * order: each counted, the named ones listed, names sorted.
   */
  async dependentsOf(reference: RecordReference): Promise<RecordDependent[]> {
    const namesByKind = new Map<DependentKind, (string | null)[]>();
    for (const probe of this.probes) {
      for (const dependent of await probe.dependentsOf(reference)) {
        RecordDependencies.add(namesByKind, dependent);
      }
    }
    return DEPENDENT_KINDS.flatMap((kind) => {
      const names = namesByKind.get(kind) ?? [];
      return names.length === 0
        ? []
        : [
            {
              kind,
              count: names.length,
              names: names
                .filter((name): name is string => name !== null)
                .toSorted((a, b) => a.localeCompare(b, 'fa')),
            },
          ];
    });
  }

  /** Throws `RecordHasDependents` when any record references `reference`. */
  async assertNoDependents(reference: RecordReference): Promise<void> {
    const dependents = await this.dependentsOf(reference);
    if (dependents.length > 0) {
      throw RecordHasDependents.of(reference, dependents);
    }
  }

  /**
   * An edit of a record that may be in use (issue #110), whole: the guard,
   * then `write` (the caller's checks, the edit and its save), then — for a
   * granted correction — the changed name/code carried into every record
   * holding a snapshot of it. Call it inside the handler's unit of work, so
   * the save and every propagator commit or roll back together.
   *
   * A granted correction changing only correctable fields passes whatever
   * references the record; so does a reordering of its composition changing
   * nothing else (issue #122) — for anyone allowed to edit it — and one
   * riding along with a granted correction. Any other edit is held to
   * `assertNoDependents()` and writes nothing. After the write, a reordering
   * is carried into every snapshot of the composition by the
   * `CompositionOrderPropagator`s. A composition change (issue #136) passes
   * only with a granted correction, and is then carried into every snapshot
   * of the composition by the `CompositionChangePropagator`s, after the
   * corrected name. A `write` that throws propagates nothing; a propagator
   * that throws fails the edit (its unit of work rolls the write back).
   */
  async editRecordInUse(
    reference: RecordReference,
    edit: EditOfRecordInUse,
    write: () => Promise<void>,
  ): Promise<void> {
    const correcting =
      edit.applyToRelatedRecords.isGranted() &&
      edit.changesOnlyCorrectableFields;
    const onlyReordering =
      edit.reorderedComposition !== undefined &&
      edit.changesOnlyCorrectableFields &&
      RecordDependencies.correctionIsEmpty(
        RecordDependencies.correctionOf(edit),
      );
    if (!correcting && !onlyReordering) {
      await this.assertNoDependents(reference);
    }
    await write();
    if (correcting) {
      await this.propagate(
        reference,
        RecordDependencies.correctionOf(edit),
        edit.before,
      );
    }
    if (edit.reorderedComposition !== undefined) {
      for (const propagator of this.orderPropagators) {
        await propagator.propagate(reference, edit.reorderedComposition);
      }
    }
    if (correcting && edit.compositionChange !== undefined) {
      for (const propagator of this.changePropagators) {
        await propagator.propagate(reference, edit.compositionChange);
      }
    }
  }

  /**
   * An edit of a record that may be in use and whose every editable field is
   * correctable (issue #126's standard BOM): the System Admin's passes
   * whatever references the record, unasked — there is nothing to confirm —
   * and what it changed is carried into every related record; anyone else's
   * is held to `assertNoDependents()` and writes nothing. Call it inside the
   * handler's unit of work, as `editRecordInUse()`.
   */
  async correctWithoutConfirmation(
    reference: RecordReference,
    edit: CorrectionWithoutConfirmation,
    write: () => Promise<void>,
  ): Promise<void> {
    const correcting = edit.editorRole === Role.SystemAdmin;
    if (!correcting) {
      await this.assertNoDependents(reference);
    }
    await write();
    if (correcting) {
      await this.propagate(
        reference,
        RecordDependencies.correctionOf(edit),
        edit.before,
      );
    }
  }

  /**
   * One propagator at a time (they write on the caller's transaction). A
   * correction that changed nothing asks none of them.
   */
  private async propagate(
    reference: RecordReference,
    correction: RecordCorrection,
    before: CorrectableFields,
  ): Promise<void> {
    if (RecordDependencies.correctionIsEmpty(correction)) {
      return;
    }
    for (const propagator of this.propagators) {
      await propagator.propagate(reference, correction, before);
    }
  }

  private static correctionIsEmpty(correction: RecordCorrection): boolean {
    return Object.values(correction).every((value) => value === undefined);
  }

  private static correctionOf({
    before,
    after,
  }: Pick<EditOfRecordInUse, 'before' | 'after'>): RecordCorrection {
    return {
      ...(after.name === before.name ? {} : { name: after.name }),
      ...RecordDependencies.changed('code', before, after),
      ...RecordDependencies.changed('standardLength', before, after),
      ...RecordDependencies.changedProduct(before, after),
    };
  }

  /** `{ product: after.product }` when the edit gives one other than before's, whole, else `{}`. */
  private static changedProduct(
    before: CorrectableFields,
    after: CorrectableFields,
  ): Pick<RecordCorrection, 'product'> | Record<string, never> {
    const { product } = after;
    const same =
      product === undefined ||
      (before.product !== undefined &&
        product.id === before.product.id &&
        product.name === before.product.name &&
        product.code === before.product.code);
    return same ? {} : { product };
  }

  /** `{ [field]: after[field] }` when the edit gives it and changes it, else `{}`. */
  private static changed<K extends 'code' | 'standardLength'>(
    field: K,
    before: CorrectableFields,
    after: CorrectableFields,
  ): Pick<RecordCorrection, K> | Record<string, never> {
    return after[field] === undefined || after[field] === before[field]
      ? {}
      : ({ [field]: after[field] } as Pick<RecordCorrection, K>);
  }

  private static add(
    namesByKind: Map<DependentKind, (string | null)[]>,
    dependent: DependentRecord,
  ): void {
    const names = namesByKind.get(dependent.kind) ?? [];
    names.push(dependent.name);
    namesByKind.set(dependent.kind, names);
  }
}
