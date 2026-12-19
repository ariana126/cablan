import { ApplicationException } from '@framework/application';
import { Identity } from '@framework/domain';

// A PM submission sent again (issue #161) for another equipment, or by
// another performer, than its earlier executions were recorded with: not the
// same submission, so none of this sending is recorded. A 409
// `pm-submission-mismatch`; the client sends it under a new submission id.
export class PmSubmissionMismatch extends ApplicationException {
  private constructor(
    message: string,
    public readonly submissionId: string,
  ) {
    super(message);
  }

  public static of(submissionId: Identity): PmSubmissionMismatch {
    return new PmSubmissionMismatch(
      `Submission ${submissionId.asString()} was recorded for another equipment or performer`,
      submissionId.asString(),
    );
  }
}
