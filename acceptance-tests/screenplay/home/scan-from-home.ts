import { d, Task } from '@serenity-js/core';
import { isVisible, Click } from '@serenity-js/web';
import { InstallTheFakeCamera } from '../common/fake-camera';
import { WaitUntil } from '../common/polling';
import { HomePage } from '../ui/home-page';
import { ViewHomePage } from './home-page-shortcuts';

/** The shortcut's label — the same in every group that offers one. */
const SCAN_SHORTCUT = 'اسکن QR تجهیز';

/**
 * «{actor} میانبر اسکن QR تجهیز گروه … را در صفحه اصلی می زند» — the home page, then the
 * «اسکن QR تجهیز» link inside the named group. The camera is installed first, before any page
 * opens, so the scan the shortcut starts finds one (`common/fake-camera.ts`); it shows nothing, so
 * the scan stays open for the step that looks at it.
 */
export const UseTheScanShortcutOfTheGroup = (group: string): Task =>
  Task.where(
    d`#actor uses the QR scan shortcut of the ${group} group on the home page`,
    InstallTheFakeCamera(),
    ViewHomePage(),
    WaitUntil(HomePage.shortcutNamed(group, SCAN_SHORTCUT), isVisible()),
    Click.on(HomePage.shortcutNamed(group, SCAN_SHORTCUT)),
  );
