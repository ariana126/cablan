import { DomainException } from '@framework/domain';

/**
 * A write that needs a reason was given none, or a blank one — a pro-forma's
 * move but an approval, a change of its settlement or conversion that needs
 * one, or a customer account's undo, set-aside, a set-aside receipt's allocation to
 * sales, or opening credit.
 * 400 `proforma-move-reason-required` (the wire type kept from area 1).
 * `record` is the pro-forma's reference or the account's detail code.
 */
export class ReasonRequired extends DomainException {
  constructor(public readonly record: string) {
    super(`A write on ${record} needs a reason`);
  }
}
