import { DomainEvent } from '@framework/domain';

/** The registration of temporary products was switched off for the whole system. */
export class TemporaryProductRegistrationDisabled implements DomainEvent {
  constructor(public readonly registrationId: string) {}
}
