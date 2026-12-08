import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { HttpStatus } from '@nestjs/common';

/**
 * Finance's problems. The sales data being unreadable is the server's side,
 * not the request's: a 503, so the client shows it and the rest of the app
 * carries on. The cause stays in the log, never in the response.
 */
export class FinanceExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return exception instanceof SalesDataUnavailable;
  }

  toProblemDetail(): ProblemDetail {
    return new ProblemDetail(
      'sales-data-unavailable',
      'Sales Data Unavailable',
      HttpStatus.SERVICE_UNAVAILABLE,
      'اطلاعات نوسا در دسترس نیست',
    );
  }
}
