import { DomainException } from '@framework/domain';

/** An approval date before the pro-forma's own date. 400 `approval-date-before-proforma`. */
export class ApprovalDateBeforeProforma extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} cannot be approved before its own date`);
  }
}
