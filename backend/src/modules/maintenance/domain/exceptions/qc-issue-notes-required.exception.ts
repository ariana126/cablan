import { DomainException } from '@framework/domain';

// An issue is never recorded without a description. Over HTTP the DTO refuses
// it first, as a validation error, so this has no problem type of its own.
export class QcIssueNotesRequired extends DomainException {
  constructor() {
    super('A QC issue needs notes describing it');
  }
}
