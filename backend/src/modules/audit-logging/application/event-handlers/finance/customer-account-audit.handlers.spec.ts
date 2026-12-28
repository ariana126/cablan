import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { recordTypesHiddenFrom } from '@audit-logging/application/service/audit-visibility';
import { AllocationUndone } from '@finance/domain/events/allocation-undone.event';
import { ChequeAwaitingCollection } from '@finance/domain/events/cheque-awaiting-collection.event';
import { ChequeReturnedToUnpaid } from '@finance/domain/events/cheque-returned-to-unpaid.event';
import { CreditMoveUndone } from '@finance/domain/events/credit-move-undone.event';
import { CreditSpendUndone } from '@finance/domain/events/credit-spend-undone.event';
import { CreditSpent } from '@finance/domain/events/credit-spent.event';
import { MovedToCredit } from '@finance/domain/events/moved-to-credit.event';
import { OpeningCreditSet } from '@finance/domain/events/opening-credit-set.event';
import { OpeningObligationUndone } from '@finance/domain/events/opening-obligation-undone.event';
import { OpeningObligationsRecorded } from '@finance/domain/events/opening-obligations-recorded.event';
import { ReceiptAllocated } from '@finance/domain/events/receipt-allocated.event';
import { ReceiptAllocatedToSales } from '@finance/domain/events/receipt-allocated-to-sales.event';
import { ReceiptSetAside } from '@finance/domain/events/receipt-set-aside.event';
import { ReturnDecided } from '@finance/domain/events/return-decided.event';
import { ReturnDecisionUndone } from '@finance/domain/events/return-decision-undone.event';
import { Role } from '@framework/domain';

import { AllocationUndoneAuditHandler } from './allocation-undone.handler';
import { ChequeAwaitingCollectionAuditHandler } from './cheque-awaiting-collection.handler';
import { ChequeReturnedToUnpaidAuditHandler } from './cheque-returned-to-unpaid.handler';
import { CreditMoveUndoneAuditHandler } from './credit-move-undone.handler';
import { CreditSpendUndoneAuditHandler } from './credit-spend-undone.handler';
import { CreditSpentAuditHandler } from './credit-spent.handler';
import { MovedToCreditAuditHandler } from './moved-to-credit.handler';
import { OpeningCreditSetAuditHandler } from './opening-credit-set.handler';
import { OpeningObligationUndoneAuditHandler } from './opening-obligation-undone.handler';
import { OpeningObligationsRecordedAuditHandler } from './opening-obligations-recorded.handler';
import { ReceiptAllocatedAuditHandler } from './receipt-allocated.handler';
import { ReceiptAllocatedToSalesAuditHandler } from './receipt-allocated-to-sales.handler';
import { ReceiptSetAsideAuditHandler } from './receipt-set-aside.handler';
import { ReturnDecidedAuditHandler } from './return-decided.handler';
import { ReturnDecisionUndoneAuditHandler } from './return-decision-undone.handler';

const CODE = '02/1/002';
const NAME = 'الکتریک پارس';
const SUBJECT = { field: 'customerAccount', value: 'الکتریک پارس (02/1/002)' };
const RECEIPT = {
  reference: 'rcp-520-1',
  label: 'دریافت سند 520',
  description: 'واریز به ملی 6007',
};
const RECEIPT_LINE = {
  field: 'receipt',
  previousValue: '',
  newValue: 'دریافت سند 520 (واریز به ملی 6007)',
};
const PREPAYMENT = {
  source: { document: 'proforma' as const, reference: 'ref-1' },
  documentNumber: '1405090801',
  title: 'پیش‌پرداخت',
};
const INSTALMENT = {
  source: { document: 'proforma' as const, reference: 'ref-1' },
  documentNumber: '1405090801',
  title: 'قسط 1 فاکتور 10347',
};
const REASON_LINE = {
  field: 'reason',
  previousValue: '',
  newValue: 'اشتباه ثبت شد',
};

function fakeProjector() {
  return { project: jest.fn().mockResolvedValue() };
}

async function projected<E>(
  Handler: new (projector: AuditLogProjector) => {
    handle(event: E): Promise<void>;
  },
  event: E,
) {
  const projector = fakeProjector();
  await new Handler(projector as unknown as AuditLogProjector).handle(event);
  return projector.project.mock.calls[0] as unknown[];
}

/** The projected entry's action and lines alone. */
async function actionAndLines<E>(
  Handler: new (projector: AuditLogProjector) => {
    handle(event: E): Promise<void>;
  },
  event: E,
) {
  const call = await projected(Handler, event);
  return call.slice(2, 4);
}

function fieldsOf(lines: unknown): string[] {
  return (lines as { field: string }[]).map((line) => line.field);
}

describe('customer account audit handlers (finance area 4)', () => {
  it('projects an allocation as one CustomerAccount entry: the receipt, then every row with its amount', async () => {
    expect(
      await projected(
        ReceiptAllocatedAuditHandler,
        new ReceiptAllocated(CODE, NAME, RECEIPT, [
          { ...PREPAYMENT, amount: '13000000' },
          { ...INSTALMENT, amount: '2000000' },
        ]),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      CODE,
      AuditAction.ReceiptAllocated,
      [
        RECEIPT_LINE,
        {
          field: 'allocations',
          previousValue: '',
          newValue:
            'پیش‌پرداخت پیش‌فاکتور 1405090801: 13,000,000؛ قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801: 2,000,000',
        },
      ],
      SUBJECT,
    ]);
  });

  it('projects an allocation’s undo with its obligation, amount and reason; an obligation whose pro-forma is gone by its title', async () => {
    expect(
      await projected(
        AllocationUndoneAuditHandler,
        new AllocationUndone(
          CODE,
          NAME,
          'اشتباه ثبت شد',
          { ...RECEIPT, description: null },
          { ...PREPAYMENT, documentNumber: null },
          '13000000',
        ),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      CODE,
      AuditAction.AllocationUndone,
      [
        { field: 'receipt', previousValue: '', newValue: 'دریافت سند 520' },
        { field: 'obligation', previousValue: '', newValue: 'پیش‌پرداخت' },
        { field: 'amount', previousValue: '', newValue: '13,000,000' },
        REASON_LINE,
      ],
      SUBJECT,
    ]);
  });

  it('names an invoice’s own obligation by its title alone — it carries the invoice’s number', async () => {
    const changes = (
      (await projected(
        ReceiptAllocatedAuditHandler,
        new ReceiptAllocated(CODE, NAME, RECEIPT, [
          {
            source: { document: 'invoice', reference: 'inv-10800' },
            documentNumber: '10800',
            title: 'قسط 1 فاکتور 10800',
            amount: '5000000',
          },
        ]),
      )) as [string, string, string, { newValue: string }[]]
    )[3];

    expect(changes[1].newValue).toBe('قسط 1 فاکتور 10800: 5,000,000');
  });

  it('projects a move to credit and its undo', async () => {
    expect(
      await projected(
        MovedToCreditAuditHandler,
        new MovedToCredit(CODE, NAME, RECEIPT, '12000000'),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      CODE,
      AuditAction.MovedToCredit,
      [
        RECEIPT_LINE,
        { field: 'amount', previousValue: '', newValue: '12,000,000' },
      ],
      SUBJECT,
    ]);
    expect(
      await actionAndLines(
        CreditMoveUndoneAuditHandler,
        new CreditMoveUndone(CODE, NAME, 'اشتباه ثبت شد', RECEIPT, '12000000'),
      ),
    ).toEqual([
      AuditAction.CreditMoveUndone,
      [
        RECEIPT_LINE,
        { field: 'amount', previousValue: '', newValue: '12,000,000' },
        REASON_LINE,
      ],
    ]);
  });

  it('projects a credit spend’s rows and a spend’s undo', async () => {
    expect(
      await actionAndLines(
        CreditSpentAuditHandler,
        new CreditSpent(CODE, NAME, [{ ...INSTALMENT, amount: '5000000' }]),
      ),
    ).toEqual([
      AuditAction.CreditSpent,
      [
        {
          field: 'allocations',
          previousValue: '',
          newValue: 'قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801: 5,000,000',
        },
      ],
    ]);
    expect(
      await actionAndLines(
        CreditSpendUndoneAuditHandler,
        new CreditSpendUndone(
          CODE,
          NAME,
          'اشتباه ثبت شد',
          INSTALMENT,
          '5000000',
        ),
      ),
    ).toEqual([
      AuditAction.CreditSpendUndone,
      [
        {
          field: 'obligation',
          previousValue: '',
          newValue: 'قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801',
        },
        { field: 'amount', previousValue: '', newValue: '5,000,000' },
        REASON_LINE,
      ],
    ]);
  });

  it('projects a set-aside with the receipt and the reason', async () => {
    expect(
      await actionAndLines(
        ReceiptSetAsideAuditHandler,
        new ReceiptSetAside(CODE, NAME, 'اشتباه ثبت شد', RECEIPT, 'pending'),
      ),
    ).toEqual([AuditAction.ReceiptSetAside, [RECEIPT_LINE, REASON_LINE]]);
  });

  it('projects a receipt’s allocation to sales with the receipt, and the reason when it was set aside', async () => {
    expect(
      await projected(
        ReceiptAllocatedToSalesAuditHandler,
        new ReceiptAllocatedToSales(CODE, NAME, null, RECEIPT, 'pending'),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      CODE,
      'ReceiptAllocatedToSales',
      [RECEIPT_LINE],
      SUBJECT,
    ]);
    expect(
      await actionAndLines(
        ReceiptAllocatedToSalesAuditHandler,
        new ReceiptAllocatedToSales(
          CODE,
          NAME,
          'اشتباه ثبت شد',
          RECEIPT,
          'set-aside',
        ),
      ),
    ).toEqual(['ReceiptAllocatedToSales', [RECEIPT_LINE, REASON_LINE]]);
  });

  describe('a bounced cheque (area 5)', () => {
    const CHEQUE = {
      reference: 'chq-530-594227',
      label: 'چک 594227',
      description: null,
    };
    const CHEQUE_LINE = {
      field: 'receipt',
      previousValue: '',
      newValue: 'چک 594227',
    };

    it('projects a return to unpaid as one entry: the cheque, what it settled, the credit moved back and the reason', async () => {
      expect(
        await projected(
          ChequeReturnedToUnpaidAuditHandler,
          new ChequeReturnedToUnpaid(
            CODE,
            NAME,
            'اشتباه ثبت شد',
            CHEQUE,
            [
              { ...PREPAYMENT, amount: '5000000' },
              { ...INSTALMENT, amount: '1000000' },
            ],
            '2000000',
          ),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.ChequeReturnedToUnpaid,
        [
          CHEQUE_LINE,
          {
            field: 'allocations',
            previousValue: '',
            newValue:
              'پیش‌پرداخت پیش‌فاکتور 1405090801: 5,000,000؛ قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801: 1,000,000',
          },
          { field: 'amount', previousValue: '', newValue: '2,000,000' },
          REASON_LINE,
        ],
        SUBJECT,
      ]);
    });

    it('leaves out the line of what the cheque was not used for', async () => {
      const [, creditAlone] = await actionAndLines(
        ChequeReturnedToUnpaidAuditHandler,
        new ChequeReturnedToUnpaid(
          CODE,
          NAME,
          'اشتباه ثبت شد',
          CHEQUE,
          [],
          '2000000',
        ),
      );
      const [, allocationAlone] = await actionAndLines(
        ChequeReturnedToUnpaidAuditHandler,
        new ChequeReturnedToUnpaid(
          CODE,
          NAME,
          'اشتباه ثبت شد',
          CHEQUE,
          [{ ...PREPAYMENT, amount: '5000000' }],
          null,
        ),
      );

      expect(fieldsOf(creditAlone)).toEqual(['receipt', 'amount', 'reason']);
      expect(fieldsOf(allocationAlone)).toEqual([
        'receipt',
        'allocations',
        'reason',
      ]);
    });

    it('projects a wait for collection with the cheque and the reason', async () => {
      expect(
        await projected(
          ChequeAwaitingCollectionAuditHandler,
          new ChequeAwaitingCollection(CODE, NAME, 'اشتباه ثبت شد', CHEQUE),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.ChequeAwaitingCollection,
        [CHEQUE_LINE, REASON_LINE],
        SUBJECT,
      ]);
    });
  });

  describe('sales returns (finance area 7)', () => {
    const RETURN_7811 = {
      reference: 'ret-7811',
      number: '7811',
      invoiceReference: 'inv-10347',
      invoiceNumber: '10347',
    };
    const RETURN_LINE = {
      field: 'salesReturn',
      previousValue: '',
      newValue: 'مرجوعی 7811 فاکتور 10347',
    };

    it('projects a decision with what it took off, gave as credit and put back into forecast', async () => {
      expect(
        await projected(
          ReturnDecidedAuditHandler,
          new ReturnDecided(
            CODE,
            NAME,
            RETURN_7811,
            [{ ...INSTALMENT, amount: '14000000' }],
            '6000000',
            { amount: '20000000', date: '2027-03-10' },
          ),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.ReturnDecided,
        [
          RETURN_LINE,
          {
            field: 'obligations',
            previousValue: '',
            newValue: 'قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801: 14,000,000',
          },
          { field: 'credit', previousValue: '', newValue: '6,000,000' },
          {
            field: 'forecast',
            previousValue: '',
            newValue: '20,000,000، 1405/12/19',
          },
        ],
        SUBJECT,
      ]);
    });

    it('leaves out what a decision did not do', async () => {
      const [, creditAlone] = await actionAndLines(
        ReturnDecidedAuditHandler,
        new ReturnDecided(CODE, NAME, RETURN_7811, [], '20000000', null),
      );
      const [, reductionAlone] = await actionAndLines(
        ReturnDecidedAuditHandler,
        new ReturnDecided(
          CODE,
          NAME,
          RETURN_7811,
          [{ ...INSTALMENT, amount: '5000000' }],
          null,
          null,
        ),
      );

      expect(fieldsOf(creditAlone)).toEqual(['salesReturn', 'credit']);
      expect(fieldsOf(reductionAlone)).toEqual(['salesReturn', 'obligations']);
    });

    it('projects an undo with the return, by its references once it is gone, and the reason', async () => {
      expect(
        await projected(
          ReturnDecisionUndoneAuditHandler,
          new ReturnDecisionUndone(CODE, NAME, 'اشتباه ثبت شد', {
            ...RETURN_7811,
            number: null,
            invoiceNumber: null,
          }),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.ReturnDecisionUndone,
        [
          { ...RETURN_LINE, newValue: 'مرجوعی ret-7811 فاکتور inv-10347' },
          REASON_LINE,
        ],
        SUBJECT,
      ]);
    });
  });

  it('projects an opening credit from the old to the new, under the code alone when the customer has no name', async () => {
    expect(
      await projected(
        OpeningCreditSetAuditHandler,
        new OpeningCreditSet(CODE, null, 'اشتباه ثبت شد', '0', '25000000'),
      ),
    ).toEqual([
      AuditRecordType.CustomerAccount,
      CODE,
      AuditAction.OpeningCreditSet,
      [
        {
          field: 'openingCredit',
          previousValue: '0',
          newValue: '25,000,000',
        },
        REASON_LINE,
      ],
      { field: 'customerAccount', value: CODE },
    ]);
  });

  it('shows CustomerAccount entries to the System Admin only', () => {
    expect(recordTypesHiddenFrom(Role.SystemAdmin)).toEqual([]);
    expect(recordTypesHiddenFrom(Role.FactoryManager)).toContain(
      AuditRecordType.CustomerAccount,
    );
    expect(recordTypesHiddenFrom(null)).toContain(
      AuditRecordType.CustomerAccount,
    );
  });

  describe('opening obligations', () => {
    const ROW = { id: 'o-1', amount: '4000000', dueDate: '2027-01-05' };
    it('records every row with its amount and due date, then the reason', async () => {
      expect(
        await projected(
          OpeningObligationsRecordedAuditHandler,
          new OpeningObligationsRecorded(CODE, NAME, 'بابت حساب قبلی', [
            ROW,
            { id: 'o-2', amount: '6000000', dueDate: '2027-02-04' },
          ]),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.OpeningObligationsRecorded,
        [
          {
            field: 'openingObligations',
            previousValue: '',
            newValue: '4,000,000، 1405/10/15؛ 6,000,000، 1405/11/15',
          },
          { field: 'reason', previousValue: '', newValue: 'بابت حساب قبلی' },
        ],
        SUBJECT,
      ]);
    });

    it('records the undone one with its amount and due date, then the reason', async () => {
      expect(
        await projected(
          OpeningObligationUndoneAuditHandler,
          new OpeningObligationUndone(CODE, NAME, 'اشتباه ثبت شد', ROW),
        ),
      ).toEqual([
        AuditRecordType.CustomerAccount,
        CODE,
        AuditAction.OpeningObligationUndone,
        [
          {
            field: 'openingObligation',
            previousValue: '',
            newValue: '4,000,000، 1405/10/15',
          },
          REASON_LINE,
        ],
        SUBJECT,
      ]);
    });
  });
});
