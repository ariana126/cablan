import {
  Actor,
  AnswersQuestions,
  d,
  Interaction,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { contain, Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { POLLING_INTERVAL_MS } from '../common/polling';
import { taskDependingOn } from '../common/task-depending-on';
import { realNameFor } from '../common/personas';
import { LetTimePass } from '../common/clock';
import {
  RegisterStandardBomForMi,
  RegisterStandardBomWithMiCodeUnlessRegistered,
} from './register-standard-bom';
import { theStandardBomRegisteredWithMiCode } from './standard-bom-details';
import { RegisterBomAndRememberIt } from './register-bom';
import { freshWeightInGrams } from './bom-details';
import { theAuditEntryIdsNotedBeforeTheCorrection } from './standard-bom-correction-effects';
import { StandardBomSummary } from './view-standard-bom-list';
import {
  AuditLogEntry,
  TheAuditLogItems,
  ViewAuditLog,
} from '../audit-logging/view-audit-log';
import { AuditChangeRow } from '../audit-logging/audit-log-details';
import { ensureTheMi } from './manufacturing-instruction';
import { readTheMiWithCode } from './manufacturing-instruction-records';
import {
  readTheStandardBomOfMi,
  standardWeightOf,
  theStandardBomWithMiCodeIn,
  WhichStandardBom,
} from './standard-boms-of-mi';

/**
 * What the System Admin's composition corrections of an MI in use leave behind (issue #136, moved
 * from the product to the MI): the standard weights of every standard BOM of the MI, the lines of
 * its daily BOMs (an added one unmeasured, `weight: null`; a replaced one keeping its weight), and
 * the audit log (one `Edited` entry on the MI, none on its standard or daily BOMs). Also the
 * preconditions that weigh one line of a standard or daily BOM.
 *
 * Every read here is an observer's (`common/observer.ts#performAsTheSystemAdmin`); the actions
 * themselves are `mi-composition-correction.ts`'s.
 */

/** A Question's actor is typed narrower than an Interaction's; every reader here is an `Actor`. */
type Reader = UsesAbilities & AnswersQuestions;

const read = async <T>(reader: Reader, resource: string): Promise<T> => {
  const actor = reader as Actor;
  await Send.a(GetRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

const theOne = <T>(matches: T[], what: string): T => {
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${what}, found ${matches.length}.`);
  }
  return matches[0];
};

/** The standard BOM «آنالیز استاندارد «…»» names: the MI's current one. */
const theStandardBomWithMiCode = async (
  actor: Reader,
  miCode: string,
): Promise<StandardBomSummary> => {
  const standardBom = theStandardBomWithMiCodeIn(
    await read<StandardBomSummary[]>(actor, 'standard-boms'),
    miCode,
  );
  if (!standardBom) {
    throw new Error(`No standard BOM with MI code "${miCode}" is registered.`);
  }
  return standardBom;
};

/** `GET boms/:id`, an unmeasured line's `weight` being `null` (issue #136). */
interface DailyBomDetail {
  id: string;
  orderNumber: string;
  standardBomId: string | null;
  components: Array<{
    id: string;
    name: string;
    materials: Array<{ id: string; name: string; weight: number | null }>;
  }>;
}

const theDailyBomWithOrderNumber = async (
  actor: Reader,
  orderNumber: string,
): Promise<DailyBomDetail> => {
  const { id } = theOne(
    (
      await read<Array<{ id: string; orderNumber: string }>>(actor, 'boms')
    ).filter((bom) => bom.orderNumber === orderNumber),
    `daily BOM with order number "${orderNumber}"`,
  );
  return read<DailyBomDetail>(actor, `boms/${id}`);
};

const theLineOf = <M extends { name: string }>(
  composition: Array<{ name: string; materials: M[] }>,
  componentName: string,
  materialName: string,
  where: string,
): M => {
  const line = composition
    .find((component) => component.name === componentName)
    ?.materials.find((material) => material.name === materialName);
  if (!line) {
    throw new Error(
      `${where} has no material "${materialName}" in component "${componentName}".`,
    );
  }
  return line;
};

const ONE_MINUTE = 60_000;

// ---------------------------------------------------------------------------------------------
// Preconditions

/** One line of a standard or daily BOM, with its weight. */
export interface WeighedLine {
  componentName: string;
  materialName: string;
  weight: number;
}

/**
 * «(اینکه) وزن استاندارد مواد اولیه «…» جز «…» آنالیز استاندارد «…» برابر «…» باشد» as a
 * precondition: the MI with that code (registered unless it is, holding that line), and its current
 * standard BOM weighing the line at that weight. When the MI has none, one is registered; when its
 * current one weighs the line otherwise, a newer one is registered a minute later (so «جاری» is
 * decided by `registeredAt` on the frozen clock) — a standard BOM in use can't be edited.
 */
export const RegisterStandardBomWeighing = (
  miCode: string,
  line: WeighedLine,
): Interaction =>
  Interaction.where(
    d`#actor makes sure standard BOM "${miCode}" weighs "${line.materialName}" of "${line.componentName}" at ${line.weight}`,
    async (reader) => {
      const actor = reader as Actor;
      const mi = await ensureTheMi(actor, {
        miCode,
        recipe: [{ name: line.componentName, materials: [line.materialName] }],
      });
      if (Number(mi.standardBomCount) > 0) {
        const current = await readTheStandardBomOfMi(actor, miCode, 'current');
        if (
          standardWeightOf(current, line.componentName, line.materialName) ===
          line.weight
        ) {
          return;
        }
        await LetTimePass(ONE_MINUTE).performAs(actor);
      }
      await RegisterStandardBomForMi(miCode, {}, [line]).performAs(actor);
    },
  );

/** «آنالیز روزانه «…» با کد MI «…» و وزن مواد اولیه «…» جز «…» برابر «…» ثبت شده باشد» — that line
 * measured at that weight, every other a fresh weight. */
export const RegisterDailyBomWeighing = (
  orderNumber: string,
  miCode: string,
  line: WeighedLine,
): Task =>
  Task.where(
    d`#actor registers daily BOM "${orderNumber}" for MI "${miCode}" weighing "${line.materialName}" of "${line.componentName}" at ${line.weight}`,
    RegisterStandardBomWithMiCodeUnlessRegistered(miCode),
    taskDependingOn(
      `#actor registers daily BOM "${orderNumber}"`,
      Question.about(`the standard BOM of MI "${miCode}"`, () =>
        theStandardBomRegisteredWithMiCode(miCode),
      ),
      (standardBom) => [
        RegisterBomAndRememberIt(
          standardBom,
          { orderNumber },
          (componentName, materialName) =>
            componentName === line.componentName &&
            materialName === line.materialName
              ? line.weight
              : freshWeightInGrams(),
        ),
        Ensure.that(LastResponse.status(), equals(201)),
      ],
    ),
  );

// ---------------------------------------------------------------------------------------------
// What a correction is measured against

/** Every daily BOM as `GET boms/:id` read it just before the change, by order number. */
let dailyBomsBeforeTheChange = new Map<string, unknown>();

/** Cleared before every scenario. */
export const forgetTheNotedDailyBomDetails = (): void => {
  dailyBomsBeforeTheChange = new Map();
};

/** Notes every daily BOM, for «آنالیز روزانه «…» ویرایش نشده باشد». */
export const NoteEveryDailyBom = (): Interaction =>
  Interaction.where('#actor notes every daily BOM', async (actor) => {
    const noted = new Map<string, unknown>();
    for (const { id, orderNumber } of await read<
      Array<{ id: string; orderNumber: string }>
    >(actor, 'boms')) {
      noted.set(orderNumber, await read<unknown>(actor, `boms/${id}`));
    }
    dailyBomsBeforeTheChange = noted;
  });

/** «آنالیز روزانه «…» ویرایش نشده باشد» — `GET boms/:id` exactly as noted before the change. */
export const EnsureDailyBomIsUnchanged = (orderNumber: string): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" is unchanged`,
    Ensure.that(
      Question.about(d`daily BOM "${orderNumber}"`, async (actor) =>
        theDailyBomWithOrderNumber(actor, orderNumber),
      ),
      equals(
        Question.about(d`daily BOM "${orderNumber}" as noted`, () => {
          const noted = dailyBomsBeforeTheChange.get(orderNumber);
          if (noted === undefined) {
            throw new Error(
              `Daily BOM "${orderNumber}" was not noted before the change this step judges.`,
            );
          }
          return noted as DailyBomDetail;
        }),
      ),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts

/**
 * «وزن استاندارد مواد اولیه «…» جز «…» آنالیز استاندارد «…» برابر «…» باشد» (the MI's current
 * standard BOM) and «… آنالیز استاندارد جاری / قبلی روش تولید «…» برابر «…» باشد».
 */
export const EnsureStandardWeightIs = (
  miCode: string,
  line: WeighedLine,
  which?: WhichStandardBom,
): Task =>
  Task.where(
    d`#actor ensures the standard weight of "${line.materialName}" of "${line.componentName}" on standard BOM "${miCode}" is ${line.weight}`,
    Ensure.that(
      Question.about(
        d`the standard weight of "${line.materialName}" of "${line.componentName}" on standard BOM "${miCode}"`,
        async (actor) =>
          standardWeightOf(
            which === undefined
              ? await theStandardBomWithMiCode(actor, miCode)
              : await readTheStandardBomOfMi(actor, miCode, which),
            line.componentName,
            line.materialName,
          ),
      ),
      equals<number | undefined>(line.weight),
    ),
  );

const TheMeasuredWeightOf = (
  orderNumber: string,
  componentName: string,
  materialName: string,
) =>
  Question.about(
    d`the weight of "${materialName}" of "${componentName}" on daily BOM "${orderNumber}"`,
    async (actor) => {
      const weight = theLineOf(
        (await theDailyBomWithOrderNumber(actor, orderNumber)).components,
        componentName,
        materialName,
        `Daily BOM "${orderNumber}"`,
      ).weight;
      return weight === null ? null : Number(weight);
    },
  );

/** «وزن مواد اولیه «…» جز «…» آنالیز روزانه «…» (همچنان / برابر) «…» باشد» */
export const EnsureDailyBomWeightIs = (
  orderNumber: string,
  line: WeighedLine,
): Task =>
  Task.where(
    d`#actor ensures the weight of "${line.materialName}" of "${line.componentName}" on daily BOM "${orderNumber}" is ${line.weight}`,
    Ensure.that(
      TheMeasuredWeightOf(orderNumber, line.componentName, line.materialName),
      equals<number | null>(line.weight),
    ),
  );

/** «مواد اولیه «…» جز «…» آنالیز روزانه «…» بدون وزن اندازه گیری شده باشد» — the line is there,
 * with `weight: null`. */
export const EnsureDailyBomLineIsUnmeasured = (
  orderNumber: string,
  componentName: string,
  materialName: string,
): Task =>
  Task.where(
    d`#actor ensures "${materialName}" of "${componentName}" on daily BOM "${orderNumber}" has no measured weight`,
    Ensure.that(
      TheMeasuredWeightOf(orderNumber, componentName, materialName),
      equals<number | null>(null),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The audit log

const AUDIT_PAGE_SIZE = 100;
/** Projection is fire-and-forget, so an absent entry is watched for a moment. */
const AUDIT_SETTLE_MILLISECONDS = 1_500;

const theEntriesOfRecord = async (
  actor: Actor,
  recordId: string,
): Promise<AuditLogEntry[]> => {
  await ViewAuditLog.viaApiUsing({
    recordId,
    page: 1,
    pageSize: AUDIT_PAGE_SIZE,
  }).performAs(actor);
  return actor.answer(TheAuditLogItems());
};

const changesOf = async (
  actor: Actor,
  entryId: string,
): Promise<AuditChangeRow[]> =>
  (
    await read<{ changes: AuditChangeRow[] }>(
      actor,
      `audit-log/${entryId}/changes`,
    )
  ).changes;

/** The MI's own new `Edited` entry — one not noted before the correction, polled for. */
const TheCompositionCorrectionEntryOf = (miCode: string) =>
  Question.about(
    d`the audit entry of the composition correction of MI "${miCode}"`,
    async (actor) => {
      const mi = await readTheMiWithCode(actor, miCode);
      const known = theAuditEntryIdsNotedBeforeTheCorrection();
      const deadline = Date.now() + 5_000;
      do {
        const entry = (await theEntriesOfRecord(actor as Actor, mi.id)).find(
          (candidate) =>
            candidate.action === 'Edited' && !known.includes(candidate.id),
        );
        if (entry) {
          return {
            actorName: entry.actorName,
            changes: await changesOf(actor as Actor, entry.id),
          };
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        `No new "Edited" audit entry for MI "${miCode}" within 5 s.`,
      );
    },
  );

/**
 * «رویداد ویرایش روش تولید «…» توسط {persona} با ترکیب قبلی «…» و ترکیب جدید «…» ثبت شده باشد» —
 * the entry by that persona, with that `component` line. ASSUMPTION: the MI's audit entry words its
 * composition like the product's did (field `component`, «جز: مواد اولیه»).
 */
export const EnsureTheMiCompositionCorrectionWasLogged = (
  miCode: string,
  personaName: string,
  composition: { previous: string; current: string },
): Task =>
  taskDependingOn(
    `#actor ensures the composition correction of MI "${miCode}" by ${personaName} was logged`,
    TheCompositionCorrectionEntryOf(miCode),
    (entry) => [
      Ensure.that(entry.actorName, equals(realNameFor(personaName))),
      Ensure.that(
        entry.changes.map(({ field, previousValue, newValue }) => ({
          field,
          previousValue,
          newValue,
        })),
        contain<AuditChangeRow>({
          field: 'component',
          previousValue: composition.previous,
          newValue: composition.current,
        }),
      ),
    ],
  );

/** «هیچ رویداد ویرایشی برای آنالیز استاندارد «…» و آنالیز روزانه «…» ثبت نشده باشد» — watched for
 * a moment: no `Edited` entry on either that was not there before the correction. */
export const EnsureNoEditWasLoggedFor = (
  miCode: string,
  orderNumber: string,
): Task =>
  Task.where(
    d`#actor ensures no edit of standard BOM "${miCode}" or daily BOM "${orderNumber}" was logged`,
    Ensure.that(
      Question.about(
        d`the new edit entries of standard BOM "${miCode}" and daily BOM "${orderNumber}"`,
        async (actor) => {
          const recordIds = [
            (await theStandardBomWithMiCode(actor, miCode)).id,
            (await theDailyBomWithOrderNumber(actor, orderNumber)).id,
          ];
          const known = theAuditEntryIdsNotedBeforeTheCorrection();
          const deadline = Date.now() + AUDIT_SETTLE_MILLISECONDS;
          let edits: string[] = [];
          do {
            edits = [];
            for (const recordId of recordIds) {
              edits.push(
                ...(await theEntriesOfRecord(actor as Actor, recordId))
                  .filter(
                    (entry) =>
                      entry.action === 'Edited' && !known.includes(entry.id),
                  )
                  .map((entry) => `${entry.recordType} ${entry.id}`),
              );
            }
            await new Promise((resolve) =>
              setTimeout(resolve, POLLING_INTERVAL_MS),
            );
          } while (edits.length === 0 && Date.now() < deadline);
          return edits;
        },
      ),
      equals<string[]>([]),
    ),
  );
