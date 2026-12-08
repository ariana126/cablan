import { d, Task } from '@serenity-js/core';
import {
  and,
  Ensure,
  isGreaterThan,
  isLessThan,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, PutRequest, Send } from '@serenity-js/rest';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';

/** One pro-forma as Nosa holds it, in the Gherkin's terms — the series included. */
export interface ProformaInNosa {
  series: number;
  number: string;
  /** Jalali, as the Gherkin writes it — «1405/09/14». */
  date: string;
  /** Jalali, or `null` when Nosa records no validity. */
  validUntil: string | null;
  customer: { detailCode: string; name: string };
  finalAmount: number;
}

/** The test stack's answer to a testing call — whichever 2xx it chooses. */
const EnsureTheTestStackAgreed = () =>
  Ensure.that(LastResponse.status(), and(isGreaterThan(199), isLessThan(300)));

/**
 * «تاریخ شروع مالی … باشد» — finance reads nothing dated before this Jalali day. Made true per
 * scenario through the test stack's `PUT testing/finance/start-date` `{ date: "YYYY-MM-DD" }`,
 * rather than trusting `FINANCE_START_DATE` in `backend/.env.test.example` to still say 2026-10-23:
 * no endpoint reads that setting back, so a step "asserting" it could only pass vacuously.
 */
export const LetTheFinanceStartDateBe = (jalaliDate: string): Task =>
  Task.where(
    d`#actor lets the finance start date be ${jalaliDate}`,
    Send.a(
      PutRequest.to('testing/finance/start-date').with({
        date: jalaliDateToIsoDate(jalaliDate),
      }),
    ),
    EnsureTheTestStackAgreed(),
  );

/**
 * «پیش‌فاکتورهای زیر در نوسا ثبت شده باشند» — exactly these pro-formas are in Nosa. The suite never
 * reaches Nosa: under `NODE_ENV=test` the backend reads sales documents from an in-memory source,
 * which `POST testing/finance/proformas` replaces wholesale (and the between-scenario truncate
 * clears). Dates cross HTTP as ISO Gregorian, an empty «اعتبار تا» as `null`.
 */
export const RecordProformasInNosa = (
  proformas: readonly ProformaInNosa[],
): Task =>
  Task.where(
    `#actor records ${proformas.length} pro-formas in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/proformas').with({
        proformas: proformas.map((proforma) => ({
          series: proforma.series,
          number: proforma.number,
          date: jalaliDateToIsoDate(proforma.date),
          validUntil:
            proforma.validUntil === null
              ? null
              : jalaliDateToIsoDate(proforma.validUntil),
          customer: { ...proforma.customer },
          finalAmount: proforma.finalAmount,
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
  );
