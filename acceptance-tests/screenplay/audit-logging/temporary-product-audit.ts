import { Actor, d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { realNameFor } from '../common/personas';
import { WaitUntil } from '../common/polling';
import {
  read,
  Reader,
  theProductNamed,
} from '../bom-registration/product-folder-records';
import { AuditChangeRow } from './audit-log-details';
import {
  AuditAction,
  AuditLogEntry,
  AuditRecordType,
  TheAuditLogItems,
  ViewAuditLog,
} from './view-audit-log';

/**
 * Temporary product registration in the audit log (registring-temporary-product.feature's last
 * rule; plan `2026-12-16-temporary-product-registration.md`). Performed as the System Admin, who
 * alone reads the log, or an observer with his account.
 */

/** An entry and its change lines, as far as a scenario can state them. */
interface RecordedEvent {
  actorName: string;
  recordType: AuditRecordType;
  action: AuditAction;
  /** New values by field: all of these are registered from nothing. */
  lines: Record<string, string>;
}

const readTheEvent = async (
  actor: Reader,
  { id, actorName, recordType, action }: AuditLogEntry,
): Promise<RecordedEvent> => {
  const { changes } = await read<{ changes: AuditChangeRow[] }>(
    actor,
    `audit-log/${id}/changes`,
  );
  return {
    actorName,
    recordType,
    action,
    lines: Object.fromEntries(
      changes.map(({ field, newValue }) => [field, newValue ?? '']),
    ),
  };
};

const TheEvents = (
  description: string,
  areWanted: (entry: AuditLogEntry) => boolean,
): QuestionAdapter<RecordedEvent[]> =>
  Question.about(description, async (answering) => {
    // A `Question`'s callback is typed narrower than the `Actor` that always calls it.
    const actor = answering as Actor;
    await ViewAuditLog.viaApiUsing({ pageSize: 100 }).performAs(actor);
    await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
    const events: RecordedEvent[] = [];
    for (const entry of (await actor.answer(TheAuditLogItems())).filter(
      areWanted,
    )) {
      events.push(await readTheEvent(actor, entry));
    }
    return events;
  });

/** The entry is waited for (`audit-log-details.ts#pollForANewAuditEventId`). */
const EnsureTheSwitchWasRecorded = (
  action: AuditAction,
  personaName: string,
): Task =>
  Task.where(
    d`#actor ensures "${action}" of temporary product registration by ${personaName} was recorded`,
    WaitUntil(
      TheEvents(
        `the "${action}" events of temporary product registration`,
        (entry) =>
          entry.recordType === 'TemporaryProductRegistration' &&
          entry.action === action,
      ),
      equals<RecordedEvent[]>([
        {
          actorName: realNameFor(personaName),
          recordType: 'TemporaryProductRegistration',
          action,
          lines: {},
        },
      ]),
    ),
  );

/** Every event of the product, so it is not also recorded as an ordinary registration. */
const EnsureTheTemporaryProductWasRecorded = (
  fullName: string,
  personaName: string,
): Task =>
  Task.where(
    d`#actor ensures the temporary registration of "${fullName}" by ${personaName} was recorded`,
    WaitUntil(
      Question.about(
        d`the events of product "${fullName}"`,
        async (answering) => {
          const { id } = await theProductNamed(answering as Actor, fullName);
          return answering.answer(
            TheEvents(
              `the events of product ${id}`,
              ({ recordId }) => recordId === id,
            ),
          );
        },
      ),
      equals<RecordedEvent[]>([
        {
          actorName: realNameFor(personaName),
          recordType: 'Product',
          action: 'RegisteredTemporarily',
          // The outline registers the first temporary product of its system.
          lines: {
            name: fullName,
            code: 'TMP-1',
            fullName,
            fullCode: 'TMP-1',
          },
        },
      ]),
    ),
  );

const SWITCH_EVENTS: Record<string, AuditAction> = {
  'فعال سازی ثبت محصول موقت': 'Activated',
  'غیرفعال سازی ثبت محصول موقت': 'Deactivated',
};

/** «رویداد «…» توسط … در رویدادهای سیستم ثبت شده باشد» — the label is the page's wording; the API
 * carries the record type, action and lines it is made from, which is what is compared. */
export const EnsureTheTemporaryProductEventWasRecorded = (
  label: string,
  personaName: string,
): Task => {
  const switched = SWITCH_EVENTS[label];
  if (switched) {
    return EnsureTheSwitchWasRecorded(switched, personaName);
  }
  const registered = /^ثبت محصول موقت "(.+)"$/.exec(label);
  if (registered) {
    return EnsureTheTemporaryProductWasRecorded(registered[1], personaName);
  }
  throw new Error(`«${label}» is not an event this step knows.`);
};
