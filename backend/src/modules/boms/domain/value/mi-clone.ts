import { Identity, ValueObject } from '@framework/domain';

import { BomComponentLine } from './bom-component-line.vo';

/** What an `MiClone` is built from. */
export interface MiCloneFields {
  readonly manufacturingInstructionId: Identity;
  readonly miCode: string;
  /** The product's full name (the product tree). */
  readonly productName: string;
  /** Its full code — `null` only before the tree's carry-over. */
  readonly productCode: string | null;
  readonly standardLength: number;
}

/**
 * The MI a daily BOM is made by, as the daily BOM keeps it (ADR 0011): its
 * id and the reporting fields copied from it (ADR 0004). Fixed at
 * registration, and changed only by an edit re-pointing the daily BOM at
 * another MI of the same product on its order (issue #101), or cloned afresh
 * for a re-sample of it.
 */
export class MiClone extends ValueObject {
  private constructor(
    private readonly _manufacturingInstructionId: Identity,
    private readonly _miCode: string,
    private readonly _productName: string,
    private readonly _productCode: string | null,
    private readonly _standardLength: number,
  ) {
    super();
  }

  static of(fields: MiCloneFields): MiClone {
    return new MiClone(
      fields.manufacturingInstructionId,
      fields.miCode,
      fields.productName,
      fields.productCode,
      fields.standardLength,
    );
  }

  public manufacturingInstructionId(): Identity {
    return this._manufacturingInstructionId;
  }

  public miCode(): string {
    return this._miCode;
  }

  /** The product's full name. */
  public productName(): string {
    return this._productName;
  }

  /** The product's full code — `null` only before the tree's carry-over. */
  public productCode(): string | null {
    return this._productCode;
  }

  public standardLength(): number {
    return this._standardLength;
  }

  /** Whether it is a clone of the same MI as `other`, whatever it copied. */
  public isOfTheSameMiAs(other: MiClone): boolean {
    return this._manufacturingInstructionId.equals(
      other._manufacturingInstructionId,
    );
  }
}

/**
 * An edit re-pointing a daily BOM at another MI (`Bom.editRepointed()`):
 * that MI, its current standard BOM — the daily BOM's new pin, `null` while
 * the MI has none — and the composition cloned from it, as one value, so a
 * re-pointing without its composition cannot be built.
 */
export interface BomRepointing {
  readonly mi: MiClone;
  readonly currentStandardBomId: Identity | null;
  readonly components: BomComponentLine[];
}

/**
 * What a re-sample of a daily BOM is made by (`Bom.resample()`): its MI
 * cloned afresh — the same MI, its product and standard length as they
 * stand now — and that MI's current standard BOM, the new daily BOM's pin
 * (`null` while it has none).
 */
export interface BomResampling {
  readonly mi: MiClone;
  readonly currentStandardBomId: Identity | null;
}
