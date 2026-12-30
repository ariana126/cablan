import { randomUUID } from 'node:crypto';
import { DataTable } from '@cucumber/cucumber';
import {
  actorCalled,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { tehranWallClockInstant } from '../common/jalali-datetime';
import { LogInAsPersona, realNameFor, usernameFor } from '../common/personas';
import { keepingTheSpotlight } from '../common/spotlight';
import { StageAnAuditEntry } from './audit-log-details';
import { bindStagedAuditRows, TrackedAuditRow } from './audit-log-fixtures';
import { AuditLogShift, TheAuditLogItems } from './view-audit-log';

/**
 * The shift of an audit entry (`audit-log-shifts.feature`), over the API. The entries are staged at
 * a Tehran instant, since a shift depends on nothing else; the clock stays where it is.
 */

interface StagedEntry extends TrackedAuditRow {
  occurredAt: Date;
}

/** The entry last staged for each persona. One left by an earlier scenario is never found: its rows
 * are truncated. */
const stagedEntries = new Map<string, StagedEntry>();

const theEntryStagedFor = (personaName: string): StagedEntry => {
  const entry = stagedEntries.get(personaName);
  if (!entry) {
    throw new Error(`No audit entry was staged for ${personaName}.`);
  }
  return entry;
};

/** Logs the persona in first, so that the account the entry is written as exists. */
export const StageAuditEntryAt = (
  personaName: string,
  jalaliDate: string,
  time: string,
): Task => {
  const entry: StagedEntry = {
    actorName: realNameFor(personaName),
    recordType: 'User',
    recordId: randomUUID(),
    action: 'Registered',
    occurredAt: tehranWallClockInstant(jalaliDate, time),
  };
  return Task.where(
    d`#actor stages an audit entry by ${personaName} at ${jalaliDate} ${time}`,
    LogInAsPersona(personaName),
    StageAnAuditEntry({
      occurredAt: entry.occurredAt.toISOString(),
      actorUsername: usernameFor(personaName),
      recordType: entry.recordType,
      recordId: entry.recordId,
      action: entry.action,
      changes: [],
    }),
    Interaction.where(d`#actor notes the entry of ${personaName}`, () => {
      stagedEntries.set(personaName, entry);
    }),
  );
};

/** «رویدادی توسط … در "…" ساعت "…" ثبت شده باشد» */
export const auditEntryWasStagedAt = (
  personaName: string,
  jalaliDate: string,
  time: string,
): Promise<void> =>
  keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      StageAuditEntryAt(personaName, jalaliDate, time),
    ),
  );

/** Whether «اینکه رویدادهای زیر …» has this feature's table, «ردیف | کاربر | روز | ساعت», rather
 * than viewing-audit-log's ten changes. */
export const isATableOfStagedEntries = (table: DataTable): boolean => {
  const header = table.raw()[0] ?? [];
  return header.includes('روز') && header.includes('ساعت');
};

export const auditEntriesWereStaged = async (
  table: DataTable,
): Promise<void> => {
  const rows = new Map<number, TrackedAuditRow>();
  for (const row of table.hashes()) {
    const personaName = row['کاربر'];
    await auditEntryWasStagedAt(personaName, row['روز'], row['ساعت']);
    rows.set(Number(row['ردیف']), theEntryStagedFor(personaName));
  }
  bindStagedAuditRows(rows);
};

/** «شب 1405/10/16»: the last word is the shift day's date, the rest the shift's name. */
export const shiftNamed = (label: string): AuditLogShift => {
  const match = /^(.+) (\d{4}\/\d{2}\/\d{2})$/.exec(label.trim());
  if (!match) {
    throw new Error(
      `"${label}" names no shift of a day (expected «شب 1405/10/16»).`,
    );
  }
  return { name: match[1], date: match[2] };
};

/** In the list the actor viewed last: the shift of the entry staged for the persona, as the Gherkin
 * writes it. */
export const TheShiftOfTheEntryBy = (
  personaName: string,
): QuestionAdapter<string> =>
  Question.about(`the shift of the entry by ${personaName}`, async (actor) => {
    const { actorName, occurredAt } = theEntryStagedFor(personaName);
    const entry = (await actor.answer(TheAuditLogItems())).find(
      (item) =>
        item.actorName === actorName &&
        new Date(item.occurredAt).getTime() === occurredAt.getTime(),
    );
    if (!entry) {
      throw new Error(
        `The list holds no entry by ${actorName} at ${occurredAt.toISOString()}.`,
      );
    }
    // A missing field is not «بدون شیفت», which the API says with a null.
    if (entry.shift === undefined) {
      throw new Error('The audit log answers its entries without a `shift`.');
    }
    return entry.shift === null
      ? 'بدون شیفت'
      : `${entry.shift.name} ${entry.shift.date}`;
  });

export const EnsureTheShiftOfTheEntryBy = (
  personaName: string,
  expected: string,
): Task =>
  Task.where(
    d`#actor ensures the shift of the entry by ${personaName} is ${expected}`,
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(TheShiftOfTheEntryBy(personaName), equals(expected)),
  );
