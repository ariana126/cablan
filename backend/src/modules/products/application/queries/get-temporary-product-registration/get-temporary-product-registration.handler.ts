import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';

import { GetTemporaryProductRegistrationQuery } from './get-temporary-product-registration.query';
import { TemporaryProductRegistrationReadModel } from './temporary-product-registration.read-model';

@QueryHandler(GetTemporaryProductRegistrationQuery)
export class GetTemporaryProductRegistrationHandler implements IQueryHandler<
  GetTemporaryProductRegistrationQuery,
  TemporaryProductRegistrationReadModel
> {
  constructor(
    private readonly registrations: TemporaryProductRegistrationRepository,
  ) {}

  async execute(): Promise<TemporaryProductRegistrationReadModel> {
    const registration = await this.registrations.current();
    return new TemporaryProductRegistrationReadModel(registration.isEnabled());
  }
}
