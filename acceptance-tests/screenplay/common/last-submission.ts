import { Interaction, notes } from '@serenity-js/core';

/**
 * Which kind of submission the actor sent last — several QC activities with one tracking number
 * (issue #132, `quality-control/qc-submission.ts`) or several PM items of one equipment (issue
 * #161, `maintenance-management/pm-scan.ts`). Both are resent by the one sentence «… همان ثبت را
 * دوباره می فرستد» (`submission-resend.ts`), which goes by this note. Kept on the actor's own
 * notepad, so it is per actor and per scenario and no earlier scenario can leave it set.
 */
export type SubmissionKind = 'qc' | 'pm';

export interface LastSubmissionNotes {
  lastSubmissionKind: SubmissionKind;
}

/** Notes that the submission the actor is about to send is of `kind`. */
export const NoteTheSubmissionKind = (kind: SubmissionKind): Interaction =>
  notes<LastSubmissionNotes>().set('lastSubmissionKind', kind);
