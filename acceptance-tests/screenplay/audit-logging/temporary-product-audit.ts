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
 * Temporary products in the audit log: their registration and its switch
 * (registring-temporary-product.feature's last rule; plan
 * `2026-12-16-temporary-product-registration.md`), and their classification
 * (product-classification.feature). Performed as the System Admin, who alone reads the log, or an
 * observer with his account.
 */

/** An entry and its change lines, as far as a scenario can state them. */
interface RecordedEvent {
  actorName: string;
  recordType: AuditRecordType;
  action: AuditAction;
  /** By field, as `linesOf` reads them. */
  lines: Record<string, string>;
}

type LinesOf = (changes: AuditChangeRow[]) => Record<string, string>;

/** New values by field, for what is registered from nothing. */
const newValuesOf: LinesOf = (changes) =>
  Object.fromEntries(
    changes.map(({ field, newValue }) => [field, newValue ?? '']),
  );

const nameChange = (from: string, to: string): string => `${from} → ${to}`;

/** The name alone, before and after. */
const theNameChangeOf: LinesOf = (changes) =>
  Object.fromEntries(
    changes
      .filter(({ field }) => field === 'name')
      .map(({ field, previousValue, newValue }) => [
        field,
        nameChange(previousValue ?? '', newValue ?? ''),
      ]),
  );

const readTheEvent = async (
  actor: Reader,
  { id, actorName, recordType, action }: AuditLogEntry,
  linesOf: LinesOf,
): Promise<RecordedEvent> => {
  const { changes } = await read<{ changes: AuditChangeRow[] }>(
    actor,
    `audit-log/${id}/changes`,
  );
  return {
    actorName,
    recordType,
    action,
    lines: linesOf(changes),
  };
};

const TheEvents = (
  description: string,
  areWanted: (entry: AuditLogEntry) => boolean,
  linesOf: LinesOf = newValuesOf,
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
      events.push(await readTheEvent(actor, entry, linesOf));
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

/** The one classification there was, taking the product from its starred full name to its new one. */
const EnsureTheClassificationWasRecorded = (
  previousName: string,
  fullName: string,
  personaName: string,
): Task =>
  Task.where(
    d`#actor ensures the classification of "${previousName}" as "${fullName}" by ${personaName} was recorded`,
    WaitUntil(
      TheEvents(
        'the classifications of products',
        ({ recordType, action }) =>
          recordType === 'Product' && action === 'Classified',
        theNameChangeOf,
      ),
      equals<RecordedEvent[]>([
        {
          actorName: realNameFor(personaName),
          recordType: 'Product',
          action: 'Classified',
          lines: { name: nameChange(previousName, fullName) },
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
  const classified = /^طبقه بندی محصول "(.+)" به "(.+)"$/.exec(label);
  if (classified) {
    return EnsureTheClassificationWasRecorded(
      classified[1],
      classified[2],
      personaName,
    );
  }
  throw new Error(`«${label}» is not an event this step knows.`);
};
