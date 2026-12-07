import { ApplicationException } from '@framework/application';

// An MI code assigned to an order names no MI (ADR 0011) — a defect in the
// request's content, so a 400, like `BomManufacturingInstructionNotFound`.
export class OrderMiCodeNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly miCode: string,
  ) {
    super(message);
  }

  public static withMiCode(miCode: string): OrderMiCodeNotFound {
    return new OrderMiCodeNotFound(
      `No manufacturing instruction exists with MI code ${miCode}`,
      miCode,
    );
  }
}
