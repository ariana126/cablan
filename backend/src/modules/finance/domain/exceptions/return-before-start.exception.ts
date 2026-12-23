import { DomainException } from '@framework/domain';

/** The returned invoice is dated before the start date, or could not be found (design T8): not decided until area 9. 400 `return-before-start`. */
export class ReturnBeforeStart extends DomainException {
  constructor(public readonly partReference: string) {
    super(
      `The invoice of return ${partReference} is from before the start date`,
    );
  }
}
