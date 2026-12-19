import { notes, Task } from '@serenity-js/core';
import { ResendThePmSubmission } from '../maintenance-management/pm-scan';
import { ResendTheQcSubmission } from '../quality-control/qc-submission';
import { LastSubmissionNotes } from './last-submission';
import { taskDependingOn } from './task-depending-on';

/**
 * «… همان ثبت را دوباره می فرستد» — said of a QC submission in recording-qc-execution (issue #132)
 * and of a PM one in recording-maintenance-execution (issue #161). Resends whichever the actor sent
 * last, as noted on their notepad (`last-submission.ts`), unchanged and under the same
 * `submissionId`, and holds the answer to the first sending's.
 */
export const ResendTheSameSubmission = {
  viaApi: (): Task =>
    taskDependingOn(
      '#actor resends the same submission (via API)',
      notes<LastSubmissionNotes>().get('lastSubmissionKind'),
      (kind) => [
        kind === 'pm'
          ? ResendThePmSubmission.viaApi()
          : ResendTheQcSubmission.viaApi(),
      ],
    ),
};
