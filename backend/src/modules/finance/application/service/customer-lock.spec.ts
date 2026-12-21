import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import { customerLockKey, exclusivelyForCustomers } from './customer-lock';

describe('exclusivelyForCustomers', () => {
  it('takes each customer’s lock once, in sorted order, around the work', async () => {
    const unitOfWork = new ImmediateUnitOfWork();
    let openDuringWork = false;

    const answer = await exclusivelyForCustomers(
      unitOfWork,
      ['02/5/620', null, '02/1/002', '02/5/620'],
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

    await exclusivelyForCustomers(unitOfWork, [null], () => {
      openDuringWork = unitOfWork.isOpen();
      return Promise.resolve();
    });

    expect(openDuringWork).toBe(true);
    expect(unitOfWork.lockKeysTaken()).toEqual([]);
  });
});
