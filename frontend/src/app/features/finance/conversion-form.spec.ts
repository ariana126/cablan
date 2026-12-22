import { describe, expect, it } from 'vitest';

import { fromIsoCalendarDate } from '../../core/date/calendar-date';
import {
  ConversionModel,
  differsFromProposal,
  firmTotal,
  remainingAfter,
  shrinkTotal,
  toConversionInput,
  toConversionModel,
} from './conversion-form';
import { PROPOSAL } from './testing/conversion-proposal';

function edited(change: (model: ConversionModel) => ConversionModel): ConversionModel {
  return change(toConversionModel(PROPOSAL));
}

describe('the conversion form', () => {
  it('opens with the proposal: each firm row and each forecast, amounts grouped in Persian digits', () => {
    const model = toConversionModel(PROPOSAL);

    expect(model.firm.map((row) => [row.termTitle, row.amount])).toEqual([
      ['قسط 1', '۷٬۰۰۰٬۰۰۰'],
      ['قسط 2', '۷٬۰۰۰٬۰۰۰'],
    ]);
    expect(model.firm[0].dueDate).toEqual(fromIsoCalendarDate('2027-01-22'));
    expect(model.shrinks.map((row) => [row.termTitle, row.currentAmount, row.shrink])).toEqual([
      ['قسط 1', 35000000, '۷٬۰۰۰٬۰۰۰'],
      ['قسط 2', 35000000, '۷٬۰۰۰٬۰۰۰'],
    ]);
    expect(model.shrinks[1].remainderDueDate).toEqual(fromIsoCalendarDate('2027-02-24'));
    expect(model.reason).toBe('');
  });

  it('adds up the firm amounts and the shrinks as typed, a blank or unreadable one as nothing', () => {
    const model = edited((m) => ({
      ...m,
      firm: [
        { ...m.firm[0], amount: '10,000,000' },
        { ...m.firm[1], amount: '' },
      ],
      shrinks: [
        { ...m.shrinks[0], shrink: '۴۰۰۰۰۰۰' },
        { ...m.shrinks[1], shrink: 'abc' },
      ],
    }));

    expect(firmTotal(model)).toBe(10000000);
    expect(shrinkTotal(model)).toBe(4000000);
  });

  it('says what a forecast is left with after its shrink, or nothing while the shrink is unreadable', () => {
    const [row] = toConversionModel(PROPOSAL).shrinks;

    expect(remainingAfter(row)).toBe(28000000);
    expect(remainingAfter({ ...row, shrink: '' })).toBe(35000000);
    expect(remainingAfter({ ...row, shrink: '۱۲x' })).toBeNull();
  });

  it('differs from the proposal only once an amount, a shrink or a date changes', () => {
    expect(differsFromProposal(toConversionModel(PROPOSAL), PROPOSAL)).toBe(false);
    expect(
      differsFromProposal(
        edited((m) => ({ ...m, firm: [{ ...m.firm[0], amount: '7,000,000' }, m.firm[1]] })),
        PROPOSAL,
      ),
    ).toBe(false);
    expect(
      differsFromProposal(
        edited((m) => ({ ...m, firm: [{ ...m.firm[0], amount: '8000000' }, m.firm[1]] })),
        PROPOSAL,
      ),
    ).toBe(true);
    expect(
      differsFromProposal(
        edited((m) => ({
          ...m,
          firm: [m.firm[0], { ...m.firm[1], dueDate: fromIsoCalendarDate('2027-03-01') }],
        })),
        PROPOSAL,
      ),
    ).toBe(true);
    expect(
      differsFromProposal(
        edited((m) => ({ ...m, shrinks: [{ ...m.shrinks[0], shrink: '0' }, m.shrinks[1]] })),
        PROPOSAL,
      ),
    ).toBe(true);
    expect(
      differsFromProposal(
        edited((m) => ({
          ...m,
          shrinks: [
            m.shrinks[0],
            { ...m.shrinks[1], remainderDueDate: fromIsoCalendarDate('2027-03-01') },
          ],
        })),
        PROPOSAL,
      ),
    ).toBe(true);
  });

  it('sends the proposal’s version and invoice amount, every firm row and every shrink', () => {
    expect(toConversionInput(toConversionModel(PROPOSAL), PROPOSAL)).toEqual({
      expectedVersion: 7,
      expectedInvoiceAmount: 20000000,
      firm: [
        { termPosition: 2, amount: 7000000, dueDate: '2027-01-22' },
        { termPosition: 3, amount: 7000000, dueDate: '2027-02-21' },
      ],
      shrinks: [
        { obligationId: 'o-1', shrink: 7000000, remainderDueDate: '2027-01-25' },
        { obligationId: 'o-2', shrink: 7000000, remainderDueDate: '2027-02-24' },
      ],
    });
  });

  it('sends the reason trimmed, and a blank shrink as 0', () => {
    const input = toConversionInput(
      edited((m) => ({
        ...m,
        shrinks: [{ ...m.shrinks[0], shrink: '' }, m.shrinks[1]],
        reason: '  کالای مرحله دوم  ',
      })),
      PROPOSAL,
    );

    expect(input.reason).toBe('کالای مرحله دوم');
    expect(input.shrinks[0].shrink).toBe(0);
  });
});
