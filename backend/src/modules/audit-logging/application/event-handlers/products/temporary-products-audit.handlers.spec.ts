import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { TemporaryProductRegistered } from '@products/domain/events/temporary-product-registered.event';
import { TemporaryProductRegistrationDisabled } from '@products/domain/events/temporary-product-registration-disabled.event';
import { TemporaryProductRegistrationEnabled } from '@products/domain/events/temporary-product-registration-enabled.event';

import { TemporaryProductRegisteredAuditHandler } from './temporary-product-registered.handler';
import { TemporaryProductRegistrationDisabledAuditHandler } from './temporary-product-registration-disabled.handler';
import { TemporaryProductRegistrationEnabledAuditHandler } from './temporary-product-registration-enabled.handler';

function fakeProjector() {
  const project = jest.fn().mockResolvedValue();
  return { project, asPort: { project } as unknown as AuditLogProjector };
}

describe('temporary products audit handlers', () => {
  it('projects the switch turned on as Activated, without lines', async () => {
    const { project, asPort } = fakeProjector();

    await new TemporaryProductRegistrationEnabledAuditHandler(asPort).handle(
      new TemporaryProductRegistrationEnabled('switch-1'),
    );

    expect(project).toHaveBeenCalledWith(
      AuditRecordType.TemporaryProductRegistration,
      'switch-1',
      AuditAction.Activated,
    );
  });

  it('projects the switch turned off as Deactivated, without lines', async () => {
    const { project, asPort } = fakeProjector();

    await new TemporaryProductRegistrationDisabledAuditHandler(asPort).handle(
      new TemporaryProductRegistrationDisabled('switch-1'),
    );

    expect(project).toHaveBeenCalledWith(
      AuditRecordType.TemporaryProductRegistration,
      'switch-1',
      AuditAction.Deactivated,
    );
  });

  it('projects a temporary product as a Product RegisteredTemporarily entry, with the lines of a registration', async () => {
    const { project, asPort } = fakeProjector();

    await new TemporaryProductRegisteredAuditHandler(asPort).handle(
      new TemporaryProductRegistered(
        'product-1',
        'کابل NYY *',
        'TMP-1',
        null,
        'کابل NYY *',
        'TMP-1',
      ),
    );

    expect(project).toHaveBeenCalledWith(
      AuditRecordType.Product,
      'product-1',
      AuditAction.RegisteredTemporarily,
      [
        { field: 'name', previousValue: '', newValue: 'کابل NYY *' },
        { field: 'code', previousValue: '', newValue: 'TMP-1' },
        { field: 'fullName', previousValue: '', newValue: 'کابل NYY *' },
        { field: 'fullCode', previousValue: '', newValue: 'TMP-1' },
      ],
    );
  });
});
