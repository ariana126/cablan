import { Answerable, d, Question, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { withLatinDigits } from '../common/persian-digits';
import { taskDependingOn } from '../common/task-depending-on';
import {
  TheStandardBomList,
  ViewStandardBomList,
} from './view-standard-bom-list';
import { BomSummary, TheBomList, ViewBomList } from './view-bom-list';
import { theStandardBomWithMiCodeIn } from './standard-boms-of-mi';

/**
 * Issue #122 — the order of components, as the standard and daily BOMs show it. Since the MI owns
 * the recipe (plan `2026-12-07-manufacturing-information.md`) the order is the MI's
 * (`manufacturing-instruction.ts#ReorderMiComponents`), and every standard and daily BOM of the MI
 * lists its components in it. These are the reads of that.
 */

/** «هادی، عایق، روکش» — the component names, in order. */
export const componentOrderFrom = (written: string): string[] =>
  written
    .split(/\s*[،,]\s*/)
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

const namesOf = (components: Array<{ name: string }>): string[] =>
  components.map((component) => component.name);

/** «ترتیب اجزای آنالیز استاندارد «…» «…» باشد» — `GET standard-boms`, the MI's current one. */
export const EnsureComponentOrderOfStandardBom = (
  miCode: string,
  order: string[],
): Task =>
  Task.where(
    d`#actor ensures the components of standard BOM "${miCode}" are in the order ${order}`,
    ViewStandardBomList(),
    Ensure.that(
      Question.about(
        d`the component order of standard BOM "${miCode}"`,
        async (actor) => {
          const standardBom = theStandardBomWithMiCodeIn(
            await actor.answer(TheStandardBomList()),
            miCode,
          );
          if (!standardBom) {
            throw new Error(`No standard BOM "${miCode}" is registered.`);
          }
          return namesOf(standardBom.components);
        },
      ),
      equals(order),
    ),
  );

const TheIdOfTheDailyBom = (orderNumber: string): Answerable<string> =>
  Question.about(d`the id of daily BOM "${orderNumber}"`, async (actor) => {
    const bom = (await actor.answer(TheBomList())).find(
      (candidate) =>
        withLatinDigits(candidate.orderNumber) === withLatinDigits(orderNumber),
    );
    if (!bom) {
      throw new Error(`No daily BOM "${orderNumber}" is registered.`);
    }
    return bom.id;
  });

/** «ترتیب اجزای آنالیز روزانه «…» «…» باشد» — `GET boms/:id`. */
export const EnsureComponentOrderOfDailyBom = (
  orderNumber: string,
  order: string[],
): Task =>
  Task.where(
    d`#actor ensures the components of daily BOM "${orderNumber}" are in the order ${order}`,
    ViewBomList(),
    taskDependingOn(
      `#actor reads daily BOM "${orderNumber}"`,
      TheIdOfTheDailyBom(orderNumber),
      (id) => [
        Send.a(GetRequest.to(`boms/${id}`)),
        Ensure.that(LastResponse.status(), equals(200)),
        Ensure.that(
          Question.about(
            d`the component order of daily BOM "${orderNumber}"`,
            async (actor) =>
              namesOf(
                (
                  await actor.answer(
                    LastResponse.body<Pick<BomSummary, 'components'>>(),
                  )
                ).components,
              ),
          ),
          equals(order),
        ),
      ],
    ),
  );
