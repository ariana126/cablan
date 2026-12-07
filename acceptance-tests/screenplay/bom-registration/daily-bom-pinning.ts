import {
  Actor,
  AnswersQuestions,
  d,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { withLatinDigits } from '../common/persian-digits';
import { StandardBomSummary } from './view-standard-bom-list';
import { standardWeightOf } from './standard-boms-of-mi';
import {
  ApprovalStatus,
  approvalStatusFor,
  approveDailyBomAsAPrecondition,
  focusOnTheDailyBom,
  rejectDailyBomAsAPrecondition,
  thatDailyBom,
} from '../bom-analyzing/daily-bom-approval';
import { readAsTheSystemAdmin } from '../common/observer';

/**
 * The pin (plan `2026-12-07-manufacturing-information.md`): every daily BOM is compared with one
 * standard BOM — its MI's current one when it was registered (or re-pointed, or re-sampled), else
 * the next one registered for its MI (late pinning); `standardBomId: null` while it waits. These
 * read the pin over HTTP (`GET boms/:id`, then the pinned standard BOM in `GET standard-boms`),
 * and put a daily BOM into a review status as a precondition.
 */

type Reader = UsesAbilities & AnswersQuestions;

interface DailyBomRead {
  id: string;
  orderNumber: string;
  trackingNumber: string;
  standardBomId: string | null;
  approvalStatus?: ApprovalStatus;
  createdAt?: string;
  registeredAt?: string;
}

const read = async <T>(reader: Reader, resource: string): Promise<T> => {
  const actor = reader as Actor;
  await Send.a(GetRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

/** Which daily BOM a step names. */
export type DailyBomNamed =
  | { orderNumber: string }
  /** «آنالیز روزانه جدید شماره ردیابی …» — the one registered last for that tracking number. */
  | { trackingNumber: string; which: 'newest' }
  /** «آنالیز روزانه عدم تایید شماره ردیابی …» — the rejected one of that tracking number. */
  | { trackingNumber: string; which: 'rejected' };

const describe = (named: DailyBomNamed): string =>
  'orderNumber' in named
    ? `daily BOM "${named.orderNumber}"`
    : `the ${named.which} daily BOM of tracking number "${named.trackingNumber}"`;

const whenRegistered = (bom: DailyBomRead): string =>
  bom.registeredAt ?? bom.createdAt ?? '';

const theDailyBom = async (
  reader: Reader,
  named: DailyBomNamed,
): Promise<DailyBomRead> => {
  const list = await read<DailyBomRead[]>(reader, 'boms');
  const details = async (bom: DailyBomRead) =>
    read<DailyBomRead>(reader, `boms/${bom.id}`);
  if ('orderNumber' in named) {
    const found = list.filter(
      (bom) =>
        withLatinDigits(bom.orderNumber) === withLatinDigits(named.orderNumber),
    );
    if (found.length !== 1) {
      throw new Error(
        `Expected one daily BOM "${named.orderNumber}", found ${found.length}.`,
      );
    }
    return details(found[0]);
  }
  const ofTheTrackingNumber = await Promise.all(
    list
      .filter((bom) => bom.trackingNumber === named.trackingNumber)
      .map(details),
  );
  const candidates =
    named.which === 'rejected'
      ? ofTheTrackingNumber.filter((bom) => bom.approvalStatus === 'rejected')
      : [...ofTheTrackingNumber]
          .sort((a, b) => whenRegistered(a).localeCompare(whenRegistered(b)))
          .slice(-1);
  if (candidates.length !== 1) {
    throw new Error(
      `Expected one ${describe(named)}, found ${candidates.length}.`,
    );
  }
  return candidates[0];
};

/** The standard weight of that line in the standard BOM the daily BOM is pinned to — `null` when
 * it is pinned to none. */
const thePinnedStandardWeightOf = async (
  reader: Reader,
  named: DailyBomNamed,
  componentName: string,
  materialName: string,
): Promise<number | null> => {
  const bom = await theDailyBom(reader, named);
  if (bom.standardBomId === null) {
    return null;
  }
  const pinned = (
    await read<StandardBomSummary[]>(reader, 'standard-boms')
  ).find((standardBom) => standardBom.id === bom.standardBomId);
  if (!pinned) {
    throw new Error(
      `${describe(named)} is pinned to standard BOM ${bom.standardBomId}, which is not listed.`,
    );
  }
  return standardWeightOf(pinned, componentName, materialName) ?? null;
};

/** «آنالیز روزانه «…» با وزن استاندارد «…» مواد اولیه «…» جز «…» مقایسه شود». */
export const EnsureDailyBomIsComparedWith = (
  named: DailyBomNamed,
  line: { componentName: string; materialName: string; weight: number },
): Task =>
  Task.where(
    d`#actor ensures ${describe(named)} is compared with a standard weight of ${line.weight}`,
    Ensure.that(
      Question.about(
        d`the standard weight ${describe(named)} is compared with for "${line.materialName}" of "${line.componentName}"`,
        (actor) =>
          thePinnedStandardWeightOf(
            actor,
            named,
            line.componentName,
            line.materialName,
          ),
      ),
      equals<number | null>(line.weight),
    ),
  );

/** «آنالیز روزانه «…» «بدون آنالیز استاندارد» باشد» — pinned to no standard BOM. */
export const EnsureDailyBomIsUnpinned = (named: DailyBomNamed): Task =>
  Task.where(
    d`#actor ensures ${describe(named)} has no standard BOM`,
    Ensure.that(
      Question.about(
        d`the standard BOM ${describe(named)} is pinned to`,
        async (actor) => (await theDailyBom(actor, named)).standardBomId,
      ),
      equals<string | null>(null),
    ),
  );

/** «وضعیت تایید آنالیز روزانه «…» (همچنان) «…» باشد» as an outcome. */
export const EnsureDailyBomApprovalStatusIs = (
  orderNumber: string,
  label: string,
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" is "${label}"`,
    Ensure.that(
      Question.about(
        d`the approval status of daily BOM "${orderNumber}"`,
        async (actor) =>
          (await theDailyBom(actor, { orderNumber })).approvalStatus,
      ),
      equals<ApprovalStatus | undefined>(approvalStatusFor(label)),
    ),
  );

/** Who reviews a daily BOM into a status, as a precondition. */
const REVIEWER = 'مصطفی';
const ROUTINE_REJECTION_REASON = 'عدم انطباق با استاندارد';

/** «وضعیت تایید آنالیز روزانه «…» «…» باشد» as a precondition — reviewed by مصطفی into it. */
export const reviewDailyBomIntoStatusAsAPrecondition = async (
  orderNumber: string,
  label: string,
): Promise<void> => {
  const bom = (await readAsTheSystemAdmin<DailyBomRead[]>('boms')).find(
    (candidate) =>
      withLatinDigits(candidate.orderNumber) === withLatinDigits(orderNumber),
  );
  if (!bom) {
    throw new Error(`No daily BOM "${orderNumber}" is registered.`);
  }
  focusOnTheDailyBom({ id: bom.id, orderNumber: bom.orderNumber });
  switch (approvalStatusFor(label)) {
    case 'approved':
      return approveDailyBomAsAPrecondition(thatDailyBom(), REVIEWER);
    case 'rejected':
      return rejectDailyBomAsAPrecondition(
        thatDailyBom(),
        REVIEWER,
        ROUTINE_REJECTION_REASON,
      );
    default:
      return undefined;
  }
};

/** «آنالیز روزانه «…» همچنان با کد MI «…» باشد». */
export const EnsureDailyBomHasMiCode = (
  orderNumber: string,
  miCode: string,
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" is still for MI "${miCode}"`,
    Ensure.that(
      Question.about(
        d`the MI code of daily BOM "${orderNumber}"`,
        async (actor) =>
          withLatinDigits(
            (
              await read<{ miCode: string }>(
                actor,
                `boms/${(await theDailyBom(actor, { orderNumber })).id}`,
              )
            ).miCode,
          ),
      ),
      equals(withLatinDigits(miCode)),
    ),
  );
