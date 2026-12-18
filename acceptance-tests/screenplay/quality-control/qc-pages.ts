import { d, Task } from '@serenity-js/core';
import { isVisible } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { LocatePage } from '../maintenance-management/maintenance-pages';
import { theEquipmentNamed } from '../maintenance-management/maintenance-records';
import { QcActivitiesPage } from '../ui/qc-activities-page';
import { QcEquipmentFolderPage } from '../ui/qc-equipment-folder-page';
import { QcInspectionPage } from '../ui/qc-inspection-page';

/**
 * Getting to the QC pages the suite drives, and waiting for them. Each starts a real browser
 * session first, on the system's clock: a «… وارد سیستم شده باشد» only authenticates the actor's
 * API ability (`maintenance-management/maintenance-pages.ts#LocatePage`).
 */

export const LocateQcActivitiesPage = (): Task =>
  LocatePage(
    '#actor locates the QC activities page',
    '/qc-activities',
    QcActivitiesPage.heading(),
  );

export const LocateQcInspectionPage = (): Task =>
  LocatePage(
    '#actor locates the QC inspection page',
    '/qc-inspection',
    QcInspectionPage.heading(),
  );

/**
 * One equipment's QC folder, `/qc-equipment/:equipmentId` (issue #157): ready once its heading
 * names the equipment and its tabs are drawn. It opens on «سوابق انجام فعالیت‌ها».
 */
export const LocateTheQcFolderOf = (equipmentName: string): Task =>
  Task.where(
    d`#actor locates the QC folder of ${equipmentName}`,
    LocatePage(
      d`#actor opens the QC folder of ${equipmentName}`,
      `/qc-equipment/${theEquipmentNamed(equipmentName).id}`,
      QcEquipmentFolderPage.heading(equipmentName),
    ),
    WaitUntil(
      QcEquipmentFolderPage.folderTab('سوابق انجام فعالیت\u200cها'),
      isVisible(),
    ),
  );
