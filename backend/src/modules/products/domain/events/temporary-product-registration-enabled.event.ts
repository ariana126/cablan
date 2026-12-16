import { DomainEvent } from '@framework/domain';

/** The registration of temporary products was switched on for the whole system. */
export class TemporaryProductRegistrationEnabled implements DomainEvent {
  constructor(public readonly registrationId: string) {}
}
