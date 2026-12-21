import { DomainException } from '@framework/domain';

/**
 * A conversion on a pro-forma whose obligations no longer add up to its
 * final amount now — area 2's «مغایرت مبلغ با تعهدات» (design §5.1).
 * 409 `obligations-mismatch`.
 */
export class ObligationsMismatch extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `Pro-forma ${reference}'s obligations do not add up to its final amount`,
    );
  }
}
