import { d, Task } from '@serenity-js/core';
import { isVisible } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { EnsureTheTabIsOpen, OpenTheTab } from '../common/tabs';
import {
  QcEquipmentFolderPage,
  qcFolderTabNamed,
} from '../ui/qc-equipment-folder-page';

/**
 * The QC folder's tabs (issue #157), as qc-execution-history.feature's last rule drives them. Tabs
 * are named as the Gherkin writes them («فعالیت های QC تجهیز», with a space) or as the page does;
 * the page object maps one to the other. The folder itself is opened by
 * `qc-pages.ts#LocateTheQcFolderOf`.
 */

/** «… زبانه «…» را در پرونده QC باز می کند» — clicks the tab and waits until it is the open one. */
export const OpenTheQcFolderTab = (name: string): Task =>
  OpenTheTab(
    d`#actor opens the QC folder tab ${name}`,
    QcEquipmentFolderPage.folderTab(qcFolderTabNamed(name)),
  );

/** «زبانه «…» در پرونده QC باز باشد» — that tab is the open one; nothing is clicked. */
export const EnsureTheQcFolderTabIsOpen = (name: string): Task =>
  EnsureTheTabIsOpen(
    d`#actor ensures the QC folder tab ${name} is open`,
    QcEquipmentFolderPage.folderTab(qcFolderTabNamed(name)),
  );

/** «فعالیت QC «…» در زبانه باز پرونده QC دیده شود» — a row of the activity in the open tab. */
export const EnsureQcActivityIsShownInTheOpenFolderTab = (
  activityName: string,
): Task =>
  Task.where(
    d`#actor ensures ${activityName} is shown in the QC folder's open tab`,
    WaitUntil(
      QcEquipmentFolderPage.cellOfTheOpenTab(activityName),
      isVisible(),
    ),
  );
