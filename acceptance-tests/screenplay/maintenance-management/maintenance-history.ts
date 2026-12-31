import { d, Interaction, Question, Task } from '@serenity-js/core';
import { Ensure, equals, isGreaterThan } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { MaintenanceHistoryView } from '../common/maintenance-history-view-context';
import {
  ApiReader,
  MaintenanceHistoryEntryReadModel,
  maintenanceHistoryResource,
  maintenanceHistorySearch,
  occurrenceStatusLabels,
  readMaintenanceHistory,
} from './maintenance-api';
import {
  theEquipmentNamed,
  theMaintenanceTaskNamed,
} from './maintenance-records';

/**
 * Issue #114: an equipment's maintenance history lists, beside every recording, each occurrence
 * nobody recorded before the next one came due — «انجام نشده», with nobody and no time. What the
 * history holds, and which entries a range or a shift selection keeps (a recording by when it was
 * done, a missed occurrence by its due date), are the backend's rules, so the history is looked at
 * and read over `POST equipment/:id/maintenance-history/search`.
 */

export const ViewMaintenanceHistory = {
  /** As the actor — anyone who works in maintenance may — the whole history or a selection. */
  viaApiUsing: (equipmentName: string, view?: MaintenanceHistoryView): Task =>
    Task.where(
      d`#actor looks at the maintenance history of ${equipmentName} for ${view ?? 'all time'}`,
      Send.a(
        PostRequest.to(
          Question.about(`the maintenance history of ${equipmentName}`, () =>
            maintenanceHistoryResource(theEquipmentNamed(equipmentName).id),
          ),
        ).with(maintenanceHistorySearch(view)),
      ),
      Ensure.that(LastResponse.status(), equals(200)),
    ),
};

/** The entries — of any kind — of `equipmentName` due on `dueDate`, within the selection if any. */
const entriesDueOn = async (
  actor: ApiReader,
  equipmentName: string,
  dueDate: string,
  view?: MaintenanceHistoryView,
): Promise<MaintenanceHistoryEntryReadModel[]> =>
  (
    await readMaintenanceHistory(
      actor,
      theEquipmentNamed(equipmentName).id,
      view,
    )
  ).filter((entry) => entry.dueDate === jalaliDateToIsoDate(dueDate));

/**
 * «وضعیت تعویض روغن اکسترودر 1 برای موعد «…» در سابقه تعمیرات اکسترودر 1 «…» باشد» — the history
 * holds exactly one entry for that occurrence, and its status reads as the Gherkin writes it
 * («بموقع», «با تاخیر», «انجام نشده»).
 */
export const EnsureHistoryStatusFor = (
  maintenanceTask: string,
  dueDate: string,
  status: string,
  view?: MaintenanceHistoryView,
): Interaction =>
  Interaction.where(
    d`#actor ensures the history shows ${maintenanceTask} due ${dueDate} as ${status}`,
    async (actor) => {
      const { activityName, equipmentName } =
        theMaintenanceTaskNamed(maintenanceTask);
      const statuses = (await entriesDueOn(actor, equipmentName, dueDate, view))
        .filter((entry) => entry.activityName === activityName)
        .map((entry) => occurrenceStatusLabels[entry.status]);
      await Ensure.that(statuses, equals([status])).performAs(actor);
    },
  );

/**
 * «انجام دهنده ای برای موعد «…» در سابقه تعمیرات اکسترودر 1 نباشد» — the history does list that
 * occurrence, and no entry of it names anybody.
 */
export const EnsureNobodyPerformedInHistory = (
  equipmentName: string,
  dueDate: string,
  view?: MaintenanceHistoryView,
): Interaction =>
  Interaction.where(
    d`#actor ensures the history of ${equipmentName} names nobody for ${dueDate}`,
    async (actor) => {
      const entries = await entriesDueOn(actor, equipmentName, dueDate, view);
      await Ensure.that(entries.length, isGreaterThan(0)).performAs(actor);
      await Ensure.that(
        entries
          .map((entry) => entry.performedBy)
          .filter((performer) => performer !== null),
        equals([]),
      ).performAs(actor);
    },
  );
