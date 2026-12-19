import { DomainException } from '@framework/domain';

// A second execution of one plan item in one submission (issue #161): the
// same «ثبت انجام» sent again while its first sending was still being saved.
// The database's unique key on (submission, plan item) is what catches it;
// the repository turns that into this. Never answered as a problem: the
// handler reports the item recorded, with the execution that got there first.
export class PmPlanItemAlreadyRecordedInSubmission extends DomainException {
  private constructor(
    message: string,
    public readonly submissionId: string,
    public readonly planItemId: string,
  ) {
    super(message);
  }

  public static of(
    submissionId: string,
    planItemId: string,
  ): PmPlanItemAlreadyRecordedInSubmission {
    return new PmPlanItemAlreadyRecordedInSubmission(
      `PM plan item ${planItemId} is already recorded in submission ${submissionId}`,
      submissionId,
      planItemId,
    );
  }
}
