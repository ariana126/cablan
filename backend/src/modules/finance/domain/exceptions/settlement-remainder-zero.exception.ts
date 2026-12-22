import { DomainException } from '@framework/domain';

/** The remainder term resolves to nothing: the other terms already reach the amount (design §5.1) of the pro-forma, or the invoice (area 3b), `reference`. 400 `settlement-remainder-zero`. */
export class SettlementRemainderZero extends DomainException {
  constructor(public readonly reference: string) {
    super(`The remainder term of ${reference} resolves to zero`);
  }
}
