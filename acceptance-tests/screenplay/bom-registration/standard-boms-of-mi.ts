import { AnswersQuestions, UsesAbilities } from '@serenity-js/core';
import { readAsTheSystemAdmin } from '../common/observer';
import {
  findTheMiWithCode,
  ManufacturingInstructionReadModel,
  readTheManufacturingInstructions,
  sameMiCode,
} from './manufacturing-instruction-records';
import { StandardBomSummary } from './view-standard-bom-list';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';

/**
 * The standard BOMs of one MI, newest first (MI, plan `2026-12-07-manufacturing-information.md`):
 * `GET standard-boms` filtered on `manufacturingInstructionId`, ordered by `registeredAt`. An MI
 * has many; «جاری» is its newest (`isCurrent`), «قبلی» the one registered before it. This is how
 * every «آنالیز استاندارد جاری / قبلی روش تولید "X"» resolves, and how «آنالیز استاندارد "X"»
 * resolves where the MI holds more than one: to the current.
 */

export type WhichStandardBom = 'current' | 'previous';

const newestFirst = (
  standardBoms: StandardBomSummary[],
): StandardBomSummary[] =>
  [...standardBoms].sort((a, b) =>
    b.registeredAt.localeCompare(a.registeredAt),
  );

/** The standard BOMs of `mi`, newest first, out of `standardBoms`. */
export const standardBomsOf = (
  standardBoms: StandardBomSummary[],
  mi: Pick<ManufacturingInstructionReadModel, 'id'>,
): StandardBomSummary[] =>
  newestFirst(
    standardBoms.filter(
      (standardBom) => standardBom.manufacturingInstructionId === mi.id,
    ),
  );

const pick = (
  ofTheMi: StandardBomSummary[],
  which: WhichStandardBom,
  miCode: string,
): StandardBomSummary => {
  const current = ofTheMi.find((standardBom) => standardBom.isCurrent);
  const found =
    which === 'current'
      ? current
      : ofTheMi.find((standardBom) => standardBom !== current);
  if (!found) {
    throw new Error(
      `MI "${miCode}" has no ${which} standard BOM (it has ${ofTheMi.length}).`,
    );
  }
  return found;
};

/** The current or previous standard BOM of the MI with `miCode`, as `reader` reads them now. */
export const readTheStandardBomOfMi = async (
  reader: UsesAbilities & AnswersQuestions,
  miCode: string,
  which: WhichStandardBom,
): Promise<StandardBomSummary> =>
  pick(await readTheStandardBomsOfMi(reader, miCode), which, miCode);

/** Every standard BOM of the MI with `miCode`, newest first. */
export const readTheStandardBomsOfMi = async (
  reader: UsesAbilities & AnswersQuestions,
  miCode: string,
): Promise<StandardBomSummary[]> => {
  const mi = findTheMiWithCode(
    await readTheManufacturingInstructions(reader),
    miCode,
  );
  if (!mi) {
    throw new Error(`No MI with code "${miCode}" is registered.`);
  }
  await Send.a(GetRequest.to('standard-boms')).performAs(reader);
  return standardBomsOf(
    await reader.answer(LastResponse.body<StandardBomSummary[]>()),
    mi,
  );
};

/** The same, read by the System Admin from anywhere (a step resolving the record to act on). */
export const theStandardBomOfMiAsTheSystemAdminReadsIt = async (
  miCode: string,
  which: WhichStandardBom,
): Promise<StandardBomSummary> => {
  const mis = (
    await readAsTheSystemAdmin<{ items: ManufacturingInstructionReadModel[] }>(
      'manufacturing-instructions',
    )
  ).items;
  const mi = mis.find((candidate) => sameMiCode(candidate.miCode, miCode));
  if (!mi) {
    throw new Error(`No MI with code "${miCode}" is registered.`);
  }
  return pick(
    standardBomsOf(
      await readAsTheSystemAdmin<StandardBomSummary[]>('standard-boms'),
      mi,
    ),
    which,
    miCode,
  );
};

/**
 * The standard BOM «آنالیز استاندارد "X"» names, out of a list: the one with that MI code — the
 * current one where the MI holds several. Older steps name a standard BOM by its MI code, which
 * named exactly one before MIs.
 */
export const theStandardBomWithMiCodeIn = (
  standardBoms: StandardBomSummary[],
  miCode: string,
): StandardBomSummary | undefined => {
  const withTheCode = standardBoms.filter((standardBom) =>
    sameMiCode(standardBom.miCode, miCode),
  );
  return (
    withTheCode.find((standardBom) => standardBom.isCurrent) ??
    newestFirst(withTheCode)[0]
  );
};

/** The weight of one line of `standardBom`, or `undefined` when it has no such line. */
export const standardWeightOf = (
  standardBom: Pick<StandardBomSummary, 'components'>,
  componentName: string,
  materialName: string,
): number | undefined => {
  const weight = standardBom.components
    .find((component) => component.name === componentName)
    ?.materials.find((material) => material.name === materialName)?.weight;
  return weight === undefined ? undefined : Number(weight);
};
