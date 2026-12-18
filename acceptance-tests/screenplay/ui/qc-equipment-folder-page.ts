import { By, PageElement } from '@serenity-js/web';

/**
 * The QC folder's tabs (issue #157), in the page's order — labelled exactly like the sections they
 * hold, ZWNJ included, with no counts.
 */
const FOLDER_TABS = [
  'سوابق انجام فعالیت\u200cها',
  'فعالیت\u200cهای QC تجهیز',
] as const;

export type QcFolderTab = (typeof FOLDER_TABS)[number];

/**
 * The page's label of a tab the Gherkin names — which writes «سوابق انجام فعالیت ها» and «فعالیت
 * های QC تجهیز» with a space where the page has a ZWNJ. Throws on a name the folder has no tab
 * for, rather than waiting for a tab that will never be drawn.
 */
export const qcFolderTabNamed = (name: string): QcFolderTab => {
  const label = FOLDER_TABS.find(
    (tab) => tab.replace(/\u200c/g, ' ') === name.replace(/\u200c/g, ' '),
  );
  if (!label) {
    throw new Error(
      `The QC folder has no tab "${name}"; its tabs are ${FOLDER_TABS.join('، ')}.`,
    );
  }
  return label;
};

const openTabPanel = () =>
  PageElement.located(By.role('tabpanel')).describedAs(
    "the QC folder's open tab",
  );

/**
 * Lean Page Object for one equipment's QC folder, `/qc-equipment/:equipmentId` (issue #119): the
 * equipment's name as the `<h1>`, its status and the way back to the shelf, then (issue #157) a
 * `mat-tab-group` of two tabs, each holding one section, a region named by its `<h2>`: «سوابق انجام
 * فعالیت‌ها» (the records — the tab the folder opens on, paged at 10 rows) and «فعالیت‌های QC
 * تجهیز» (the activities assigned, one row each, the activity's name alone in its «فعالیت» cell).
 * Only the open tab's content is in the page — Material detaches the others' elements. Locates
 * elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/quality-control/qc-folder.ts`.
 *
 * ASSUMPTION until a suite run confirms them: the tabs and the open tab's panel follow the plan
 * `docs/superpowers/plans/2026-12-17-tab-equipment-folders.md`, built alongside; the heading was
 * read from the page's source.
 */
export const QcEquipmentFolderPage = {
  /** The folder's `<h1>` is the equipment's name, once the folder is read. */
  heading: (equipmentName: string) =>
    PageElement.located(
      By.role('heading', { name: equipmentName, level: 1, exact: true }),
    ).describedAs(`QC folder heading of "${equipmentName}"`),

  /** One of the folder's tabs — a Material `tab` named exactly by its label. */
  folderTab: (name: QcFolderTab) =>
    PageElement.located(By.role('tab', { name, exact: true })).describedAs(
      `QC folder tab «${name}»`,
    ),

  /**
   * The open tab's content. Material draws a `tabpanel` per tab but marks every closed one
   * `aria-hidden`, and role locators skip those, so the one unnamed `tabpanel` they find is the
   * open tab's.
   */
  openTabPanel: () => openTabPanel(),

  /** A table cell reading exactly `text` in the open tab — an activity's row in its section. */
  cellOfTheOpenTab: (text: string) =>
    PageElement.located(By.role('cell', { name: text, exact: true }))
      .of(openTabPanel())
      .describedAs(`cell "${text}" in the QC folder's open tab`),
};
