import { TemporaryProductRegistration } from '@products/domain/temporary-product-registration.aggregate';

export interface TemporaryProductRegistrationRecord {
  /** Always `TemporaryProductRegistration.ID`: there is one row. */
  id: string;
  enabled: boolean;
  lastNumber: number;
}

export const TemporaryProductRegistrationMapper = {
  toDomain({
    enabled,
    lastNumber,
  }: TemporaryProductRegistrationRecord): TemporaryProductRegistration {
    return TemporaryProductRegistration.fromPersistence(enabled, lastNumber);
  },

  toPersistence(
    entity: TemporaryProductRegistration,
  ): TemporaryProductRegistrationRecord {
    return {
      id: entity.id.asString(),
      enabled: entity.isEnabled(),
      lastNumber: entity.lastNumber(),
    };
  },
};
