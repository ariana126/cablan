import { DomainException } from '@framework/domain';

/** A fixed due date before the pro-forma's own date (design §5.2). 400 `settlement-due-date-before-proforma`. */
export class SettlementDueDateBeforeProforma extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `A term of pro-forma ${reference} is due before the pro-forma's date`,
    );
  }
}
