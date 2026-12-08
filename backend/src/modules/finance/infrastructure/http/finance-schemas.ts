import { domainErrorSchema } from '@framework/infrastructure';

export const SalesDataUnavailableResponse = {
  description: 'Nosa, where the sales documents are kept, cannot be read',
  schema: domainErrorSchema(
    'sales-data-unavailable',
    'Sales Data Unavailable',
    503,
    'اطلاعات نوسا در دسترس نیست',
  ),
};
