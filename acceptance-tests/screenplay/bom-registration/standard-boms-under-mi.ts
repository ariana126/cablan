import {
  AnswersQuestions,
  d,
  Interaction,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import {
  contain,
  Ensure,
  equals,
  includes,
  isGreaterThan,
  isLessThan,
  isPresent,
} from '@serenity-js/assertions';
import {
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { readAsTheSystemAdmin } from '../common/observer';
import { EnsureProblemDetail } from '../common/problem-detail';
import { withLatinDigits } from '../common/persian-digits';
import { RowActions } from '../common/row-actions';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  LocateStandardBomsPage,
  OpenNewStandardBomForm,
  SearchAndSelectMi,
  SelectOption,
  WaitForTheDeleteConfirmationToBeAnswered,
  WaitForTheStandardBomFormToBeAnswered,
} from './standard-bom-form';
import {
  ManufacturingInstructionReadModel,
  readTheCatalog,
  readTheMiWithCode,
  sameMiCode,
} from './manufacturing-instruction-records';
import { StandardBomSummary } from './view-standard-bom-list';
import {
  readTheStandardBomOfMi,
  readTheStandardBomsOfMi,
  standardWeightOf,
  theStandardBomOfMiAsTheSystemAdminReadsIt,
  WhichStandardBom,
} from './standard-boms-of-mi';
import { freshWeightInGrams } from './standard-bom-details';
import { RegisterUnderlyingComponentsAndMaterials } from './products-form';
import { freshMaterialInComponent } from './product-details';
import { RegisterStandardBomForMi } from './register-standard-bom';
import { PatchTheMi } from './manufacturing-instruction';
import { taskDependingOn } from '../common/task-depending-on';

/**
 * The standard BOMs of an MI (plan `2026-12-07-manufacturing-information.md`, registring-standard-
 * bom's rules from «آنالیز استاندارد برای همه مواد اولیه روش تولید خود …»): a weight for every line
 * of the MI and none outside it, the newest registered the MI's current («جاری»), «فعال» the sales
 * flag only. Facts are read over the API (`GET standard-boms`, resolved per MI by
 * `standard-boms-of-mi.ts`); the plain actions drive `/standard-boms`, whose list tells an MI's
 * standard BOMs apart by «تاریخ ثبت» and «جاری».
 */

type Reader = UsesAbilities & AnswersQuestions;

/** A line of an MI: a material of one of its components. */
export interface MiLine {
  componentName: string;
  materialName: string;
}

const isYes = (label: string): boolean => {
  if (label === 'بله') return true;
  if (label === 'خیر') return false;
  throw new Error(`«${label}» is neither «بله» nor «خیر».`);
};

const describeWhich = (which: WhichStandardBom): string =>
  which === 'current' ? 'current' : 'previous';

// ---------------------------------------------------------------------------------------------
// Facts

/** What a step says one standard BOM of an MI holds; only the stated parts are compared. */
export interface StatedStandardBom {
  line?: MiLine & { weight: number };
  description?: string;
  active?: boolean;
}

const whatIsStated = (
  standardBom: StandardBomSummary,
  stated: StatedStandardBom,
) => ({
  ...(stated.line
    ? {
        weight: standardWeightOf(
          standardBom,
          stated.line.componentName,
          stated.line.materialName,
        ),
      }
    : {}),
  ...(stated.description !== undefined
    ? { description: standardBom.description ?? '' }
    : {}),
  ...(stated.active !== undefined ? { active: standardBom.active } : {}),
});

/**
 * «آنالیز استاندارد جاری / قبلی روش تولید «…» (وزن استاندارد … برابر «…» (و توضیحات «…») داشته
 * باشد / «فعال|غیرفعال» باشد / همچنان «…» باشد)».
 */
export const EnsureTheStandardBomOfMiHolds = (
  miCode: string,
  which: WhichStandardBom,
  stated: StatedStandardBom,
): Task =>
  Task.where(
    d`#actor ensures the ${describeWhich(which)} standard BOM of MI "${miCode}" holds ${stated}`,
    Ensure.that(
      Question.about(
        d`the ${describeWhich(which)} standard BOM of MI "${miCode}"`,
        async (actor) =>
          whatIsStated(
            await readTheStandardBomOfMi(actor, miCode, which),
            stated,
          ),
      ),
      equals({
        ...(stated.line ? { weight: stated.line.weight } : {}),
        ...(stated.description !== undefined
          ? { description: stated.description }
          : {}),
        ...(stated.active !== undefined ? { active: stated.active } : {}),
      }),
    ),
  );

/** One row of «آنالیزهای استاندارد روش تولید «…» به صورت زیر باشند». */
export interface StandardBomOfMiRow {
  weight: number;
  current: boolean;
}

/** The header «وزن استاندارد <material> در <component>» names the line the column weighs. */
export const lineNamedByTheHeader = (header: string): MiLine => {
  const match = /^وزن استاندارد (.+) در (.+)$/.exec(header.trim());
  if (!match) {
    throw new Error(`«${header}» does not name a standard weight column.`);
  }
  return { materialName: match[1], componentName: match[2] };
};

export const currentFrom = isYes;

/** «آنالیزهای استاندارد روش تولید «…» به صورت زیر باشند» — every standard BOM of the MI, newest
 * first as the table lists them, with that line's weight and whether it is current. */
export const EnsureTheStandardBomsOfMiAre = (
  miCode: string,
  line: MiLine,
  rows: StandardBomOfMiRow[],
): Task =>
  Task.where(
    d`#actor ensures the standard BOMs of MI "${miCode}" are ${rows}`,
    Ensure.that(
      Question.about(d`the standard BOMs of MI "${miCode}"`, async (actor) =>
        (await readTheStandardBomsOfMi(actor, miCode)).map((standardBom) => ({
          weight: standardWeightOf(
            standardBom,
            line.componentName,
            line.materialName,
          ),
          current: standardBom.isCurrent,
        })),
      ),
      equals(rows),
    ),
  );

/** «آنالیز استاندارد «…» محصول «…» و متراژ استاندارد «…» را از روش تولید خود نشان دهد». */
export const EnsureTheStandardBomShowsItsMi = (
  miCode: string,
  productName: string,
  standardLength: number,
): Task =>
  Task.where(
    d`#actor ensures standard BOM "${miCode}" shows product "${productName}" and standard length ${standardLength}`,
    Ensure.that(
      Question.about(
        d`the product and standard length standard BOM "${miCode}" shows`,
        async (actor) => {
          const standardBom = await readTheStandardBomOfMi(
            actor,
            miCode,
            'current',
          );
          return {
            productName: standardBom.productName,
            standardLength: Number(standardBom.standardLength),
          };
        },
      ),
      equals({ productName, standardLength }),
    ),
  );

/** The standard BOM an attempt on «آنالیز استاندارد قبلی / جاری …» aimed at, noted first. */
let standardBomAimedAt: StandardBomSummary | undefined;

/** Notes the current or previous standard BOM of the MI, before an attempt on it. */
export const noteTheStandardBomOfMi = async (
  miCode: string,
  which: WhichStandardBom,
): Promise<void> => {
  standardBomAimedAt = await theStandardBomOfMiAsTheSystemAdminReadsIt(
    miCode,
    which,
  );
};

export const forgetTheStandardBomAimedAt = (): void => {
  standardBomAimedAt = undefined;
};

const theStandardBomAimedAt = (): StandardBomSummary => {
  if (!standardBomAimedAt) {
    throw new Error(
      'No standard BOM was noted before the attempt this step judges.',
    );
  }
  return standardBomAimedAt;
};

/** «آنالیز استاندارد قبلی روش تولید «…» از سیستم حذف نشده باشد» — the one noted is still listed. */
export const EnsureTheStandardBomAimedAtIsStillRegistered = (): Task =>
  Task.where(
    '#actor ensures the standard BOM aimed at is still registered',
    Ensure.that(
      Question.about('the ids of the standard BOMs', async () =>
        (await readAsTheSystemAdmin<StandardBomSummary[]>('standard-boms')).map(
          (standardBom) => standardBom.id,
        ),
      ),
      contain(theStandardBomAimedAt().id),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The list on `/standard-boms`

const readTheListRows = async (
  actor: Reader,
): Promise<Array<Record<string, string>>> => {
  const headers = (
    await actor.answer(Text.ofAll(StandardBomsPage.listColumnHeaders()))
  ).map((header) => header.trim());
  const rows: Array<Record<string, string>> = [];
  for (const row of await actor.answer(StandardBomsPage.listRows())) {
    const cells = await actor.answer(
      Text.ofAll(StandardBomsPage.cellsOfRow().of(row)),
    );
    rows.push(
      Object.fromEntries(
        headers.map((header, index) => [
          header,
          withLatinDigits((cells[index] ?? '').replace(/\s+/g, ' ').trim()),
        ]),
      ),
    );
  }
  return rows;
};

/** «{actor} لیست آنالیزهای استاندارد را مشاهده می کند» — `/standard-boms`, its rows loaded. */
export const ViewTheStandardBomList = (): Task =>
  Task.where(
    '#actor views the standard BOM list',
    LocateStandardBomsPage(),
    WaitUntil(StandardBomsPage.listRows().count(), isGreaterThan(0)),
  );

/**
 * «در لیست آنالیزهای استاندارد ردیف های زیر برای کد MI «…» دیده شود» — the list's rows of that MI
 * code, compared on the table's columns (digits made Latin) as a set: the step says which rows are
 * seen, not in what order. A «تاریخ ثبت» given as a date matches a cell that shows the date and its
 * time.
 */
export const EnsureTheListShowsTheRowsOfMi = (
  miCode: string,
  expected: Array<Record<string, string>>,
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  const datesOnly = expected.every(
    (row) => !(row['تاریخ ثبت'] ?? '').trim().includes(' '),
  );
  const asStated = (row: Record<string, string>) =>
    Object.fromEntries(
      columns.map((column) => {
        const shown = withLatinDigits(row[column] ?? '').trim();
        return [
          column,
          column === 'تاریخ ثبت' && datesOnly ? shown.split(/\s+/)[0] : shown,
        ];
      }),
    );
  const key = (row: Record<string, string>) => JSON.stringify(row);
  const wanted = expected
    .map((row) =>
      Object.fromEntries(
        columns.map((column) => [column, withLatinDigits(row[column]).trim()]),
      ),
    )
    .map(key)
    .sort();
  return Task.where(
    d`#actor ensures the standard BOM list shows the rows of MI "${miCode}"`,
    Ensure.that(
      Question.about(d`the list rows of MI "${miCode}"`, async (actor) => {
        const rows = (await readTheListRows(actor)).filter((row) =>
          sameMiCode(row['کد MI'] ?? '', miCode),
        );
        return rows.map(asStated).map(key).sort();
      }),
      equals(wanted),
    ),
  );
};

/** Opens the actions menu of the list row of `miCode`'s current or previous standard BOM (told
 * apart by its «جاری» cell) and chooses «حذف», then waits for the confirmation. */
const OpenTheDeleteConfirmationOfTheStandardBomOfMi = (
  miCode: string,
  which: WhichStandardBom,
): Interaction =>
  Interaction.where(
    d`#actor opens the delete confirmation of the ${describeWhich(which)} standard BOM of MI "${miCode}"`,
    async (actor) => {
      await WaitUntil(
        StandardBomsPage.listRows().count(),
        isGreaterThan(0),
      ).performAs(actor);
      const headers = (
        await actor.answer(Text.ofAll(StandardBomsPage.listColumnHeaders()))
      ).map((header) => header.trim());
      const miCodeColumn = headers.indexOf('کد MI');
      const currentColumn = headers.indexOf('جاری');
      if (miCodeColumn === -1 || currentColumn === -1) {
        throw new Error(
          `The standard BOM list has no «کد MI» or «جاری» column (it has: ${headers.join(' | ')}).`,
        );
      }
      for (const row of await actor.answer(StandardBomsPage.listRows())) {
        const cells = (
          await actor.answer(Text.ofAll(StandardBomsPage.cellsOfRow().of(row)))
        ).map((cell) => cell.trim());
        if (
          sameMiCode(cells[miCodeColumn] ?? '', miCode) &&
          isYes(cells[currentColumn] ?? '') === (which === 'current')
        ) {
          await Click.on(
            StandardBomsPage.actionsButtonOfRow().of(row),
          ).performAs(actor);
          await WaitUntil(RowActions.deleteMenuItem(), isVisible()).performAs(
            actor,
          );
          await Click.on(RowActions.deleteMenuItem()).performAs(actor);
          await WaitUntil(
            StandardBomsPage.confirmDeleteButton(),
            isVisible(),
          ).performAs(actor);
          return;
        }
      }
      throw new Error(
        `The standard BOM list shows no ${describeWhich(which)} standard BOM of MI "${miCode}".`,
      );
    },
  );

/** «{actor} (تلاش می کند) آنالیز استاندارد جاری / قبلی روش تولید «…» را حذف (کند / می کند)» —
 * the row's «حذف», then the confirmation's «حذف آنالیز», waited for its answer. */
export const DeleteTheStandardBomOfMi = (
  miCode: string,
  which: WhichStandardBom,
): Task =>
  Task.where(
    d`#actor deletes the ${describeWhich(which)} standard BOM of MI "${miCode}"`,
    LocateStandardBomsPage(),
    OpenTheDeleteConfirmationOfTheStandardBomOfMi(miCode, which),
    Click.on(StandardBomsPage.confirmDeleteButton()),
    WaitForTheDeleteConfirmationToBeAnswered(),
  );

// ---------------------------------------------------------------------------------------------
// The form

/** «{actor} فرم ثبت آنالیز استاندارد جدید را برای روش تولید «…» باز می کند». */
export const OpenTheNewStandardBomFormForMi = (miCode: string): Task =>
  Task.where(
    d`#actor opens the new standard BOM form for MI "${miCode}"`,
    OpenNewStandardBomForm(),
    SearchAndSelectMi(miCode),
  );

/**
 * «فرم برای مواد اولیه … جز … (و مواد اولیه … جز …) وزن استاندارد بخواهد» — a weight field for each
 * line, inside its component's group, and no other weight field.
 */
export const EnsureTheFormAsksForTheWeightsOf = (lines: MiLine[]): Task =>
  Task.where(
    d`#actor ensures the standard BOM form asks for the weights of ${lines}`,
    ...lines.map((line) =>
      WaitUntil(
        StandardBomsPage.weightField(line.materialName).of(
          StandardBomsPage.componentGroup(line.componentName),
        ),
        isPresent(),
      ),
    ),
    Ensure.that(StandardBomsPage.weightFields().count(), equals(lines.length)),
  );

/**
 * «{actor} برای روش تولید «…» آنالیز استانداردی فقط با وزن استاندارد مواد اولیه «…» جز «…» ثبت می
 * کند» — the form, «فعال», only the stated weights typed, saved; the form answers with an error.
 */
export const RegisterStandardBomWithOnlyTheWeightsOf = (
  miCode: string,
  lines: MiLine[],
): Task =>
  Task.where(
    d`#actor registers a standard BOM for MI "${miCode}" with only the weights of ${lines}`,
    OpenTheNewStandardBomFormForMi(miCode),
    SelectOption(StandardBomsPage.activeToggle(), 'فعال'),
    ...lines.map((line) =>
      Enter.theValue(`${freshWeightInGrams()}`).into(
        StandardBomsPage.weightField(line.materialName).of(
          StandardBomsPage.componentGroup(line.componentName),
        ),
      ),
    ),
    Click.on(StandardBomsPage.submitButton()),
    WaitForTheStandardBomFormToBeAnswered(),
  );

/** «پیغام خطای وزن استاندارد مواد اولیه «…» جز «…» نشان داده شود» — that field's `mat-error`. */
export const EnsureTheStandardWeightErrorIsShownFor = (line: MiLine): Task =>
  Task.where(
    d`#actor ensures a standard weight error is shown for "${line.materialName}" of "${line.componentName}"`,
    WaitUntil(
      StandardBomsPage.fieldError().of(
        StandardBomsPage.weightFormFieldsIn(line.componentName)
          .where(Text, includes(`«${line.materialName}»`))
          .first(),
      ),
      isVisible(),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Over HTTP

/**
 * «{actor} تلاش می کند برای روش تولید «…» آنالیز استانداردی با وزن استاندارد مواد اولیه «…» جز «…»
 * ثبت کند» — a line the MI doesn't have: the form offers no field for it, so `POST standard-boms`
 * with every line of the MI plus that one (its material registered first unless it is).
 */
export const AttemptToRegisterStandardBomWithALineOutsideTheMi = (
  miCode: string,
  line: MiLine,
): Task =>
  Task.where(
    d`#actor attempts to register a standard BOM for MI "${miCode}" weighing "${line.materialName}" of "${line.componentName}" (via API)`,
    RegisterUnderlyingComponentsAndMaterials([
      {
        name: line.componentName,
        materials: [freshMaterialInComponent({ name: line.materialName })],
      },
    ]),
    Interaction.where(
      d`#actor posts a standard BOM for MI "${miCode}" with the extra line`,
      async (actor) => {
        const mi: ManufacturingInstructionReadModel = await readTheMiWithCode(
          actor,
          miCode,
        );
        const catalog = await readTheCatalog(actor);
        await Send.a(
          PostRequest.to('standard-boms').with({
            manufacturingInstructionId: mi.id,
            active: true,
            weights: [
              ...mi.components.flatMap((component) =>
                component.materials.map((material) => ({
                  componentId: component.componentId,
                  materialId: material.materialId,
                  weight: freshWeightInGrams(),
                })),
              ),
              {
                componentId: catalog.componentId(line.componentName),
                materialId: catalog.materialId(line.materialName),
                weight: freshWeightInGrams(),
              },
            ],
          }),
        ).performAs(actor);
      },
    ),
  );

/** «پیغام خطای نبودن مواد اولیه «…» جز «…» در روش تولید «…» نشان داده شود» — 400
 * `standard-bom-line-not-in-mi`. */
export const EnsureToldTheLineIsNotInTheMi = (): Task =>
  EnsureProblemDetail(400, 'standard-bom-line-not-in-mi');

/**
 * «آنالیز استاندارد جدیدی برای روش تولید «…» با مجموع وزن مواد اولیه N ثبت شده باشد» — the MI's
 * lines weighed to that total: every line but the first 1 g, the first the rest.
 */
export const weightsTotalling = (
  mi: Pick<ManufacturingInstructionReadModel, 'components'>,
  total: number,
): Array<MiLine & { weight: number }> => {
  const lines = mi.components.flatMap((component) =>
    component.materials.map((material) => ({
      componentName: component.name,
      materialName: material.name,
    })),
  );
  return lines.map((line, index) => ({
    ...line,
    weight:
      index === 0 ? Math.round((total - (lines.length - 1)) * 100) / 100 : 1,
  }));
};

/** Ensures the last request answered with success — a precondition made over HTTP. */
export const EnsureItSucceeded = (): Task =>
  Task.where(
    '#actor ensures the request succeeded',
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );

/**
 * «{actor} تلاش می کند روش تولید آنالیز استاندارد «…» را (به «…») تغییر دهد» — `PATCH
 * standard-boms/:id` naming another MI (`toMiCode`, else the first other one registered); the edit
 * form has no control for it. Refused with 409 `record-has-dependents` while a daily BOM is pinned to
 * it, with 400 `standard-bom-manufacturing-instruction-immutable` otherwise (issue #146).
 */
export const AttemptToMoveTheStandardBomToAnotherMi = (
  miCode: string,
  toMiCode?: string,
): Task =>
  Task.where(
    toMiCode === undefined
      ? d`#actor attempts to move standard BOM "${miCode}" to another MI (via API)`
      : d`#actor attempts to move standard BOM "${miCode}" to MI "${toMiCode}" (via API)`,
    Interaction.where(
      d`#actor sends standard BOM "${miCode}" with another MI`,
      async (actor) => {
        const standardBom = await theStandardBomOfMiAsTheSystemAdminReadsIt(
          miCode,
          'current',
        );
        const another = (
          await readAsTheSystemAdmin<{
            items: ManufacturingInstructionReadModel[];
          }>('manufacturing-instructions')
        ).items.find((mi) =>
          toMiCode === undefined
            ? !sameMiCode(mi.miCode, miCode)
            : sameMiCode(mi.miCode, toMiCode),
        );
        if (!another) {
          throw new Error(
            toMiCode === undefined
              ? `No MI other than "${miCode}" is registered.`
              : `No MI "${toMiCode}" is registered.`,
          );
        }
        await Send.a(
          PatchRequest.to(`standard-boms/${standardBom.id}`).with({
            manufacturingInstructionId: another.id,
          }),
        ).performAs(actor);
      },
    ),
  );

/** «پیغام خطای ثابت بودن روش تولید آنالیز استاندارد نشان داده شود» — after the move above, on a
 * standard BOM no daily BOM is pinned to. */
export const EnsureToldTheStandardBomKeepsItsMi = (): Task =>
  EnsureProblemDetail(400, 'standard-bom-manufacturing-instruction-immutable');

/** «آنالیز استاندارد جدیدی برای روش تولید «…» با مجموع وزن مواد اولیه N ثبت شده باشد» — over HTTP,
 * the MI's lines weighed to that total (`weightsTotalling`). */
export const RegisterStandardBomForMiTotalling = (
  miCode: string,
  total: number,
): Task =>
  taskDependingOn(
    d`#actor registers a standard BOM for MI "${miCode}" totalling ${total}`,
    Question.about(d`MI "${miCode}"`, (actor) =>
      readTheMiWithCode(
        actor as unknown as Parameters<typeof readTheMiWithCode>[0],
        miCode,
      ),
    ),
    (mi) => [RegisterStandardBomForMi(miCode, {}, weightsTotalling(mi, total))],
  );

/**
 * «یاشار متراژ استاندارد روش تولید «…» را به «…» اصلاح کرده باشد» — the System Admin's correction
 * of an MI in use: `PATCH manufacturing-instructions/:id` `{ standardLength, applyToRelatedRecords:
 * true }`, checked to have succeeded.
 */
export const CorrectTheStandardLengthOfMi = (
  miCode: string,
  standardLength: number,
): Task =>
  Task.where(
    d`#actor corrects the standard length of MI "${miCode}" to ${standardLength} (via API)`,
    PatchTheMi(miCode, () => ({
      standardLength,
      applyToRelatedRecords: true,
    })),
    EnsureItSucceeded(),
  );
