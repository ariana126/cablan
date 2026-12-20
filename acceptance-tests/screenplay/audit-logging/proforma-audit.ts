import { d, Interaction, Question, Task } from '@serenity-js/core';
import { contain, Ensure, equals, not } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { realNameFor } from '../common/personas';
import { targetAuditEvent } from './audit-log-details';
import { auditEventFor } from './material-import-audit';
import {
  AuditAction,
  auditRecordTypeFor,
  AuditRecordType,
  TheAuditLogItems,
} from './view-audit-log';

/**
 * viewing-audit-log.feature's pro-forma rule (finance area 1): a pro-forma's move is logged under
 * record type `Proforma` («پیش‌فاکتور»), its id the Nosa reference, and only the System Admin sees
 * such entries. The moves themselves are preconditions made by the named persona
 * (`finance/proforma-status.ts#moveTheProformaAsAPrecondition`), which wait until the entry is in the
 * log — so these checks judge the list the actor viewed afterwards, never a projection on its way.
 */

interface LatestEntry {
  actorName: string;
  recordType: AuditRecordType;
  action: AuditAction;
}

const TheLatestAuditEntry = () =>
  Question.about(
    'the latest audit entry',
    async (actor): Promise<LatestEntry> => {
      const [latest] = await actor.answer(TheAuditLogItems());
      if (!latest) {
        throw new Error('The audit log shows no events.');
      }
      return {
        actorName: latest.actorName,
        recordType: latest.recordType,
        action: latest.action,
      };
    },
  );

/**
 * «آخرین رویداد، رویداد «…» توسط … با نوع رکورد «…» باشد» — the first entry of the list just viewed
 * is that event (`material-import-audit.ts#auditEventFor`), by the name the system stores for the
 * persona, of that record type. That entry becomes «آن رویداد» for «جزئیات تغییرات آن رویداد …».
 */
export const EnsureTheLatestAuditEventIsOfType = (
  label: string,
  personaName: string,
  recordTypeLabel: string,
): Task =>
  Task.where(
    d`#actor ensures the latest audit event is a "${label}" by ${personaName} on a ${recordTypeLabel}`,
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      TheLatestAuditEntry(),
      equals<LatestEntry>({
        actorName: realNameFor(personaName),
        recordType: auditRecordTypeFor(recordTypeLabel),
        action: auditEventFor(label).action,
      }),
    ),
    Interaction.where('#actor takes it as «آن رویداد»', async (actor) => {
      const [latest] = await actor.answer(TheAuditLogItems());
      targetAuditEvent(latest.id);
    }),
  );

/**
 * «هیچ رویدادی با نوع رکورد «…» در آن نباشد» — the list the actor viewed was answered and holds no
 * entry of that record type. The precondition proved such an entry is in the log, so an empty
 * result here is the filter, not a projection still on its way.
 */
export const EnsureNoAuditEventOfRecordType = (recordTypeLabel: string): Task =>
  Task.where(
    d`#actor ensures no ${recordTypeLabel} entry is listed`,
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about('the record types listed', async (actor) =>
        (await actor.answer(TheAuditLogItems())).map(
          (entry) => entry.recordType,
        ),
      ),
      not(contain(auditRecordTypeFor(recordTypeLabel))),
    ),
  );
