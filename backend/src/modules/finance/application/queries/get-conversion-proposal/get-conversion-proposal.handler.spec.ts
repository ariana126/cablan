import {
  ProformaInvoiceNotFound,
  ProformaNotFound,
} from '@finance/application/exceptions';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaNotApproved } from '@finance/domain/exceptions/proforma-not-approved.exception';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import { GetConversionProposalHandler } from './get-conversion-proposal.handler';
import { GetConversionProposalQuery } from './get-conversion-proposal.query';

const NOW = new Date('2026-12-31T06:30:00.000Z');
const INVOICE_10347 = linkedInvoice('10347', 20_000_000n);

function makeSut(statuses = new InMemoryProformaStatusRepository()) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE_10347);
  return new GetConversionProposalHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
  );
}

describe('GetConversionProposalHandler', () => {
  it('answers the proposal for a linked invoice, with the invoice and the version', async () => {
    const statuses = new InMemoryProformaStatusRepository();
    await statuses.save(approvedWithBrdTerms(NOW));

    const reading = await makeSut(statuses).execute(
      new GetConversionProposalQuery('ref-1', 'inv-10347'),
    );

    expect(reading.invoice).toBe(INVOICE_10347);
    expect(reading.version).toBe(3);
    expect(reading.proposal.prepaymentShare).toBe(6_000_000n);
    expect(reading.proposal.firm.map((row) => row.amount)).toEqual([
      7_000_000n,
      7_000_000n,
    ]);
  });

  it('refuses a pro-forma not in the sales data', async () => {
    await expect(
      makeSut().execute(new GetConversionProposalQuery('ref-9', 'inv-10347')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('refuses an invoice not linked to the pro-forma', async () => {
    await expect(
      makeSut().execute(new GetConversionProposalQuery('ref-1', 'inv-10412')),
    ).rejects.toBeInstanceOf(ProformaInvoiceNotFound);
  });

  it('refuses a pro-forma that is not approved', async () => {
    await expect(
      makeSut().execute(new GetConversionProposalQuery('ref-1', 'inv-10347')),
    ).rejects.toBeInstanceOf(ProformaNotApproved);
  });
});
