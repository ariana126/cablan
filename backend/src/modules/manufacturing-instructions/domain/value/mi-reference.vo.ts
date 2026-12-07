import { Identity, ValueObject } from '@framework/domain';

import { MiCode } from './mi-code.vo';
import { StandardLength } from './standard-length.vo';

/**
 * An MI's particulars as a standard BOM's events carry them (ADR 0011): its
 * id, code, standard length and product's full name. A standard BOM holds
 * only its MI's id; its handler reads the MI and hands this in to whatever
 * records an event, so what the events say is the MI as it stands.
 */
export class MiReference extends ValueObject {
  private constructor(
    private readonly _manufacturingInstructionId: Identity,
    private readonly _miCode: MiCode,
    private readonly _standardLength: StandardLength,
    private readonly _productName: string,
  ) {
    super();
  }

  static of(
    manufacturingInstructionId: Identity,
    miCode: MiCode,
    standardLength: StandardLength,
    productName: string,
  ): MiReference {
    return new MiReference(
      manufacturingInstructionId,
      miCode,
      standardLength,
      productName,
    );
  }

  public manufacturingInstructionId(): Identity {
    return this._manufacturingInstructionId;
  }

  public miCode(): MiCode {
    return this._miCode;
  }

  public standardLength(): StandardLength {
    return this._standardLength;
  }

  /** Its product's full name. */
  public productName(): string {
    return this._productName;
  }
}
