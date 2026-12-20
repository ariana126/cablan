import { DomainException } from '@framework/domain';

/** An approval date after today (in Tehran). 400 `approval-date-in-future`. */
export class ApprovalDateInFuture extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} cannot be approved on a day after today`);
  }
}
