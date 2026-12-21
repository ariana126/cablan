import { DomainException } from '@framework/domain';

/** The remainder term resolves to nothing: the other terms already reach the final amount (design §5.1). 400 `settlement-remainder-zero`. */
export class SettlementRemainderZero extends DomainException {
  constructor(public readonly reference: string) {
    super(`The remainder term of pro-forma ${reference} resolves to zero`);
  }
}
