import { DomainException } from '@framework/domain';

/** Every move but an approval needs a reason, not blank. 400 `proforma-move-reason-required`. */
export class ProformaMoveReasonRequired extends DomainException {
  constructor(public readonly reference: string) {
    super(`A move of pro-forma ${reference} needs a reason`);
  }
}
