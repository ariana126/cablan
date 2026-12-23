import { DomainException } from '@framework/domain';

/** What voiding or closing the pro-forma would free or release is no longer what the user saw (area 7b, design §5.8). 409 `proforma-ending-changed`. */
export class ProformaEndingChanged extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `What ending pro-forma ${reference} does has changed since it was read`,
    );
  }
}
