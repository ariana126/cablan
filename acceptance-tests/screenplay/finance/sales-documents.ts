import { d, Interaction, Task } from '@serenity-js/core';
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
  /** `null` for a customer matching no detail account — the Gherkin leaves both cells empty. */
  customer: { detailCode: string; name: string } | null;
  finalAmount: number;
}

/**
 * What the suite last made true of the world outside Cablan, this scenario: the start date and the
 * pro-formas in Nosa. Only for reaching a pro-forma finance can't see
 * (`proforma-status.ts#referenceOfTheProforma`); reset before every scenario, since the truncate
 * resets the backend's side.
 */
let financeStartDate: string | undefined;
let proformasInNosa: readonly ProformaInNosa[] = [];

export const forgetTheSalesDocuments = (): void => {
  financeStartDate = undefined;
  proformasInNosa = [];
};

/** The Jalali start date the scenario set, if it set one. */
export const theFinanceStartDate = (): string | undefined => financeStartDate;

/** The series-20 pro-forma with this number the scenario put in Nosa, if any. */
export const theProformaInNosaNumbered = (
  number: string,
): ProformaInNosa | undefined =>
  proformasInNosa.find(
    (proforma) => proforma.series === 20 && proforma.number === number,
  );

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
    PutTheFinanceStartDate(jalaliDate),
    Interaction.where(d`#actor notes the start date ${jalaliDate}`, () => {
      financeStartDate = jalaliDate;
    }),
  );

/** The start date moved without noting it — for a look behind the scenes that puts it back. */
export const PutTheFinanceStartDate = (jalaliDate: string): Task =>
  Task.where(
    d`#actor puts the finance start date at ${jalaliDate}`,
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
 * clears). Dates cross HTTP as ISO Gregorian, an empty «اعتبار تا» as `null`, and a customer
 * with neither a detail code nor a name as `null` (the endpoint refuses empty strings).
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
          customer:
            proforma.customer === null ? null : { ...proforma.customer },
          finalAmount: proforma.finalAmount,
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the pro-formas in Nosa', () => {
      proformasInNosa = [...proformas];
    }),
  );
