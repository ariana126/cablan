import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import {
  customerLockKey,
  customerLockKeys,
  exclusively,
  invoiceLockKey,
} from './customer-lock';

describe('exclusively', () => {
  it('takes each customer’s lock once, in sorted order, around the work', async () => {
    const unitOfWork = new ImmediateUnitOfWork();
    let openDuringWork = false;

    const answer = await exclusively(
      unitOfWork,
      customerLockKeys(['02/5/620', null, '02/1/002', '02/5/620']),
      () => {
        openDuringWork = unitOfWork.isOpen();
        return Promise.resolve('done');
      },
    );

    expect(answer).toBe('done');
    expect(openDuringWork).toBe(true);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey('02/1/002'),
      customerLockKey('02/5/620'),
    ]);
  });

  it('runs the work in a plain unit of work when there is no customer to lock', async () => {
    const unitOfWork = new ImmediateUnitOfWork();
    let openDuringWork = false;

    await exclusively(unitOfWork, customerLockKeys([null]), () => {
      openDuringWork = unitOfWork.isOpen();
      return Promise.resolve();
    });

    expect(openDuringWork).toBe(true);
    expect(unitOfWork.lockKeysTaken()).toEqual([]);
  });

  it('takes customer and invoice locks in one sorted order', async () => {
    const unitOfWork = new ImmediateUnitOfWork();

    await exclusively(
      unitOfWork,
      [
        invoiceLockKey('inv-10801'),
        customerLockKey('02/5/700'),
        invoiceLockKey('inv-10800'),
        customerLockKey('02/1/002'),
      ],
      () => Promise.resolve(),
    );

    expect(unitOfWork.lockKeysTaken()).toEqual([
      'finance:customer:02/1/002',
      'finance:customer:02/5/700',
      'finance:invoice:inv-10800',
      'finance:invoice:inv-10801',
    ]);
  });

  it('takes each key once', async () => {
    const unitOfWork = new ImmediateUnitOfWork();

    await exclusively(
      unitOfWork,
      [invoiceLockKey('inv-10800'), invoiceLockKey('inv-10800')],
      () => Promise.resolve(),
    );

    expect(unitOfWork.lockKeysTaken()).toEqual(['finance:invoice:inv-10800']);
  });
});
