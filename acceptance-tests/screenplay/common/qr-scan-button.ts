import { Task } from '@serenity-js/core';
import { Ensure } from '@serenity-js/assertions';
import { QrScanButton } from '../ui/qr-scan-button';
import { isInView } from './phone-screen';

/**
 * «دکمه اسکن QR تجهیز در دید او باشد» — on whatever page the actor scrolled, `/qc-inspection`
 * (issue #160) or the daily PM list (issue #161): the page's one «اسکن QR تجهیز» button lies whole
 * inside the screen and nothing covers it (`phone-screen.ts#isInView`, which also fails when the
 * page shows none or several).
 */
export const EnsureTheQrScanButtonIsInView = (): Task =>
  Task.where(
    '#actor ensures the QR scan button is in view',
    Ensure.eventually(QrScanButton.onThePage(), isInView()),
  );
