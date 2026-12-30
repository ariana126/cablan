import { d, Task } from '@serenity-js/core';
import { includes } from '@serenity-js/assertions';
import { Text } from '@serenity-js/web';
import { withLatinDigits } from '../common/persian-digits';
import { WaitUntil } from '../common/polling';
import { EnsureProblemDetail } from '../common/problem-detail';
import { lastRefusalDoor } from '../common/refusal-door-context';
import { asRead } from '../common/texts-at-once';
import { OpenDialog } from '../ui/dialog-alert';

/**
 * «به او گفته شود که …» of the shift programs, read where the attempt was made
 * (`common/refusal-door-context.ts`, which every «تلاش …» step sets): the open dialog's alert, or
 * the problem the API answered.
 */

interface Refusal {
  status: number;
  problem: string;
  message: string;
}

const EnsureToldInTheDialog = (message: string): Task =>
  Task.where(
    d`#actor ensures the dialog says ${message}`,
    WaitUntil(
      Text.of(OpenDialog.alert()).as((text) => withLatinDigits(asRead(text))),
      includes(message),
    ),
  );

const EnsureTold = ({ status, problem, message }: Refusal): Task =>
  lastRefusalDoor() === 'browser'
    ? EnsureToldInTheDialog(message)
    : EnsureProblemDetail(status, problem);

export const EnsureToldTheProgramStartsTooEarly = (): Task =>
  EnsureTold({
    status: 409,
    problem: 'shift-program-starts-too-early',
    message: 'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود.',
  });

export const EnsureToldTheProgramHasStarted = (): Task =>
  EnsureTold({
    status: 409,
    problem: 'shift-program-already-started',
    message: 'برنامه ای که شروع شده قابل ویرایش یا لغو نیست.',
  });

export const EnsureToldTheCurrentShiftStays = (): Task =>
  EnsureTold({
    status: 409,
    problem: 'current-shift-cannot-be-corrected',
    message: 'شیفت در جریان تا پایان آن قابل اصلاح نیست.',
  });

/** Always in the dialog: every attempt that writes its shifts out goes through the browser. */
export const EnsureToldTheShiftsOverlap = (
  first: string,
  second: string,
  dayIndex: number,
): Task =>
  EnsureToldInTheDialog(
    `شیفت های «${first}» و «${second}» روز ${dayIndex} روی هم افتاده اند.`,
  );
