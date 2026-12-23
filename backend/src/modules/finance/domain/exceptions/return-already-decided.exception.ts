import { DomainException } from '@framework/domain';

/** The return part has a decision in force already: it is decided whole, once (design T3). 409 `return-already-decided`. */
export class ReturnAlreadyDecided extends DomainException {
  constructor(public readonly partReference: string) {
    super(`Return ${partReference} is already decided`);
  }
}
