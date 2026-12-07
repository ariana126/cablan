import { ApplicationException } from '@framework/application';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';

// Thrown when an MI is registered, or edited, with an MI code another MI
// already has (compared after digit normalisation). A 409
// `mi-code-already-exists` carrying `miCode`.
export class MiCodeAlreadyExists extends ApplicationException {
  private constructor(
    message: string,
    public readonly miCode: MiCode,
  ) {
    super(message);
  }

  public static withMiCode(miCode: MiCode): MiCodeAlreadyExists {
    return new MiCodeAlreadyExists(
      `A manufacturing instruction already exists with MI code ${miCode.asString()}`,
      miCode,
    );
  }
}
