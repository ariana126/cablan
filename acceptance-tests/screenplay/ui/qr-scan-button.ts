import { By, PageElement } from '@serenity-js/web';

/**
 * The one «اسکن QR تجهیز» button of whichever page is shown — `/qc-inspection` (issue #160) or the
 * daily PM list (issue #161): a filled button in the page header, pinned to the bottom of the
 * screen on a phone, one button at every width. Shared, like `app-shell.ts`, because the
 * "always within reach" rule says the same of both pages. ASSUMPTION on the daily list until a
 * suite run confirms it.
 */
export const QrScanButton = {
  onThePage: () =>
    PageElement.located(
      By.role('button', { name: 'اسکن QR تجهیز', exact: true }),
    ).describedAs('the QR scan button of the page'),
};
