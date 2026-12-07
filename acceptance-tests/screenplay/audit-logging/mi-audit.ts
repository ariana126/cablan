import { Activity, Actor, actorCalled, Question } from '@serenity-js/core';
import { contain, Ensure, isLessThan } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { POLLING_INTERVAL_MS } from '../common/polling';
import { LogInAsPersona, realNameFor } from '../common/personas';
import { readAsTheSystemAdmin } from '../common/observer';
import { keepingTheSpotlight } from '../common/spotlight';
import { withLatinDigits } from '../common/persian-digits';
import {
  DeleteMi,
  PatchTheMi,
  RegisterMiUnlessRegistered,
  ReorderMiComponents,
} from '../bom-registration/manufacturing-instruction';
import {
  findTheMiWithCode,
  ManufacturingInstructionReadModel,
} from '../bom-registration/manufacturing-instruction-records';
import { RegisterUnderlyingComponentsAndMaterials } from '../bom-registration/products-form';
import { freshMaterialInComponent } from '../bom-registration/product-details';
import {
  auditEventIdsFor,
  pollForANewAuditEventId,
  targetAuditEvent,
} from './audit-log-details';
import {
  AuditAction,
  AuditRecordType,
  TheAuditLogItems,
  ViewAuditLog,
} from './view-audit-log';

/**
 * The MI in the audit log (viewing-audit-log.feature's MI rules; plan
 * `2026-12-07-manufacturing-information.md`): its registration, edits and deletion are recorded
 * under the record type `ManufacturingInstruction` («روش تولید»). Every precondition is made over
 * the API **as the persona named**, then — where the scenario reads «آن رویداد» — the entry it
 * caused is targeted. The audit log is System-Admin-only, so entries are looked up as یاشار.
 */

const theAdmin = async () => {
  const admin = actorCalled('یاشار');
  await admin.attemptsTo(LogInAsPersona('یاشار'));
  return admin;
};

const theMi = async (
  miCode: string,
): Promise<ManufacturingInstructionReadModel> => {
  const mi = findTheMiWithCode(
    (
      await readAsTheSystemAdmin<{
        items: ManufacturingInstructionReadModel[];
      }>('manufacturing-instructions')
    ).items,
    miCode,
  );
  if (!mi) {
    throw new Error(`No MI with code "${miCode}" is registered.`);
  }
  return mi;
};

/** `change` performed by the persona over the API, checked to have succeeded. */
const asThePersona = (personaName: string, change: Activity): Promise<void> =>
  keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      LogInAsPersona(personaName),
      change,
      Ensure.that(LastResponse.status(), isLessThan(300)),
    ),
  );

/** A change of the MI by the persona; its `Edited` entry targeted for «… آن رویداد …». */
const editTheMiForTheAuditLog = async (
  editorName: string,
  miCode: string,
  change: Activity,
): Promise<void> => {
  const mi = await theMi(miCode);
  const eventsBefore = await auditEventIdsFor(await theAdmin(), mi.id);
  await asThePersona(editorName, change);
  targetAuditEvent(
    await pollForANewAuditEventId(
      await theAdmin(),
      mi.id,
      'Edited',
      eventsBefore,
    ),
  );
};

/** «{persona} ترتیب اجزای روش تولید «…» را به «…» تغییر داده باشد». */
export const reorderMiForTheAuditLog = (
  editorName: string,
  miCode: string,
  order: string[],
): Promise<void> =>
  editTheMiForTheAuditLog(
    editorName,
    miCode,
    ReorderMiComponents.viaApiUsing(miCode, order),
  );

/**
 * «{persona} مواد اولیه «…» را در جز «…» روش تولید «…» با «…» جایگزین کرده باشد» — an MI no record
 * uses, so the plain edit: the composition sent back with the material swapped (the replacement
 * registered first unless it is).
 */
export const replaceMaterialOfMiForTheAuditLog = async (
  editorName: string,
  miCode: string,
  componentName: string,
  materialName: string,
  replacementName: string,
): Promise<void> => {
  await keepingTheSpotlight(async () => {
    const admin = await theAdmin();
    await admin.attemptsTo(
      RegisterUnderlyingComponentsAndMaterials([
        {
          name: componentName,
          materials: [freshMaterialInComponent({ name: replacementName })],
        },
      ]),
    );
  });
  const materials =
    await readAsTheSystemAdmin<Array<{ id: string; name: string }>>(
      'materials',
    );
  const replacement = materials.find(
    (material) => material.name === replacementName,
  );
  if (!replacement) {
    throw new Error(`No material named "${replacementName}" is registered.`);
  }
  return editTheMiForTheAuditLog(
    editorName,
    miCode,
    PatchTheMi(miCode, (mi) => ({
      components: mi.components.map((component) => ({
        componentId: component.componentId,
        materials: component.materials.map((material) => ({
          materialId:
            component.name === componentName && material.name === materialName
              ? replacement.id
              : material.materialId,
        })),
      })),
    })),
  );
};

/** «{persona} روش تولید «…» را برای محصول «…» ثبت کرده باشد». */
export const registerMiForTheAuditLog = (
  editorName: string,
  miCode: string,
  productName: string,
): Promise<void> =>
  asThePersona(editorName, RegisterMiUnlessRegistered({ miCode, productName }));

/** «{persona} متراژ استاندارد روش تولید «…» را از «…» به «…» تغییر داده باشد» — the MI made true
 * at the first length (by the System Admin, unless it is), then changed by the persona. */
export const changeMiStandardLengthForTheAuditLog = async (
  editorName: string,
  miCode: string,
  from: number,
  to: number,
): Promise<void> => {
  await keepingTheSpotlight(async () =>
    (await theAdmin()).attemptsTo(
      RegisterMiUnlessRegistered({ miCode, standardLength: from }),
    ),
  );
  return editTheMiForTheAuditLog(
    editorName,
    miCode,
    PatchTheMi(miCode, () => ({ standardLength: to })),
  );
};

/** «{persona} روش تولید «…» را حذف کرده باشد» — the MI made true first, then deleted by them. */
export const deleteMiForTheAuditLog = async (
  editorName: string,
  miCode: string,
): Promise<void> => {
  await keepingTheSpotlight(async () =>
    (await theAdmin()).attemptsTo(RegisterMiUnlessRegistered({ miCode })),
  );
  return asThePersona(editorName, DeleteMi.viaApiUsing(miCode));
};

// ---------------------------------------------------------------------------------------------
// «رویداد «…» توسط … با نوع رکورد «…» در لیست رویدادهای سیستم باشد»

const RECORD_TYPE_BY_LABEL: Record<string, AuditRecordType> = {
  'روش تولید': 'ManufacturingInstruction',
};

/** The action a label opens with: «ثبت …», «تغییر …» / «ویرایش …», «حذف …». */
const actionOf = (label: string): AuditAction => {
  if (label.startsWith('ثبت')) {
    return 'Registered';
  }
  if (label.startsWith('حذف')) {
    return 'Deleted';
  }
  if (label.startsWith('تغییر') || label.startsWith('ویرایش')) {
    return 'Edited';
  }
  throw new Error(`No audit action is known for the event label "${label}".`);
};

/**
 * The list the actor viewed holds an entry by that persona, of that record type and that action —
 * viewed again for a few seconds while the entry is projected. The label itself («ثبت روش تولید
 * جدید با کد MI "MI-100"», «تغییر متراژ استاندارد از "305" به "310"») is the page's wording of the
 * entry; the API carries the record type and action it is built from, which is what is compared.
 */
export const ensureTheListHoldsAnEventOfType = async (
  actor: Actor,
  label: string,
  personaName: string,
  recordTypeLabel: string,
): Promise<void> => {
  const recordType = RECORD_TYPE_BY_LABEL[recordTypeLabel];
  if (!recordType) {
    throw new Error(`"${recordTypeLabel}" is not a known record type label.`);
  }
  const expected = {
    actorName: realNameFor(personaName),
    recordType,
    action: actionOf(withLatinDigits(label)),
  };
  const holdsIt = async (): Promise<boolean> =>
    (await actor.answer(TheAuditLogItems())).some(
      (entry) =>
        entry.actorName === expected.actorName &&
        entry.recordType === expected.recordType &&
        entry.action === expected.action,
    );
  const deadline = Date.now() + 5_000;
  while (!(await holdsIt()) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL_MS));
    await actor.attemptsTo(ViewAuditLog.viaApiUsing());
  }
  await actor.attemptsTo(
    Ensure.that(
      Question.about('the kinds of the audit entries listed', async (who) =>
        (await who.answer(TheAuditLogItems())).map((entry) => ({
          actorName: entry.actorName,
          recordType: entry.recordType,
          action: entry.action,
        })),
      ),
      contain(expected),
    ),
  );
};
