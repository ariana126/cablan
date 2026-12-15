import { EventHandlers } from '@audit-logging/application/event-handlers';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { DomainEventHandlerOf } from '@framework/application';
import { DomainEvent } from '@framework/domain';
import { ProductAttributeDeleted } from '@products/domain/events/product-attribute-deleted.event';
import { ProductAttributeRegistered } from '@products/domain/events/product-attribute-registered.event';
import { ProductAttributeRenamed } from '@products/domain/events/product-attribute-renamed.event';
import { ProductAttributeValueAdded } from '@products/domain/events/product-attribute-value-added.event';
import { ProductAttributeValueRemoved } from '@products/domain/events/product-attribute-value-removed.event';
import { ProductAttributeValueRenamed } from '@products/domain/events/product-attribute-value-renamed.event';
import { ProductFamilyAllowedValuesChanged } from '@products/domain/events/product-family-allowed-values-changed.event';
import { ProductFamilyAttributeAdded } from '@products/domain/events/product-family-attribute-added.event';
import { ProductFamilyAttributeRemoved } from '@products/domain/events/product-family-attribute-removed.event';
import { ProductFamilyDeleted } from '@products/domain/events/product-family-deleted.event';
import { ProductFamilyEdited } from '@products/domain/events/product-family-edited.event';
import { ProductFamilyRegistered } from '@products/domain/events/product-family-registered.event';

import { ProductAttributeDeletedAuditHandler } from './product-attribute-deleted.handler';
import { ProductAttributeRegisteredAuditHandler } from './product-attribute-registered.handler';
import { ProductAttributeRenamedAuditHandler } from './product-attribute-renamed.handler';
import { ProductAttributeValueAddedAuditHandler } from './product-attribute-value-added.handler';
import { ProductAttributeValueRemovedAuditHandler } from './product-attribute-value-removed.handler';
import { ProductAttributeValueRenamedAuditHandler } from './product-attribute-value-renamed.handler';
import { ProductFamilyAllowedValuesChangedAuditHandler } from './product-family-allowed-values-changed.handler';
import { ProductFamilyAttributeAddedAuditHandler } from './product-family-attribute-added.handler';
import { ProductFamilyAttributeRemovedAuditHandler } from './product-family-attribute-removed.handler';
import { ProductFamilyDeletedAuditHandler } from './product-family-deleted.handler';
import { ProductFamilyEditedAuditHandler } from './product-family-edited.handler';
import { ProductFamilyRegisteredAuditHandler } from './product-family-registered.handler';

type Handler = new (
  projector: AuditLogProjector,
) => DomainEventHandlerOf<DomainEvent>;

/** What the handler of `event` records: its type, id, action and lines. */
async function recorded(
  HandlerOfEvent: Handler,
  event: DomainEvent,
): Promise<unknown[]> {
  const project = jest.fn<Promise<void>, unknown[]>(() => Promise.resolve());
  await new HandlerOfEvent({
    project,
  } as unknown as AuditLogProjector).handle(event);
  expect(project).toHaveBeenCalledTimes(1);
  return project.mock.calls[0];
}

const allowedValuesRecorded = (event: ProductFamilyAllowedValuesChanged) =>
  recorded(ProductFamilyAllowedValuesChangedAuditHandler, event);

const line = (field: string, previousValue: string, newValue: string) => ({
  field,
  previousValue,
  newValue,
});

const ATTRIBUTE = AuditRecordType.ProductAttribute;
const FAMILY = AuditRecordType.ProductFamily;
const { Registered, Edited, Deleted } = AuditAction;

// Issue #149: what products are classified by, in lines saying what changed.
describe('product classification audit handlers', () => {
  it.each<[Handler, DomainEvent, unknown[]]>([
    [
      ProductAttributeRegisteredAuditHandler,
      new ProductAttributeRegistered('a-1', 'جنس هادی'),
      [ATTRIBUTE, 'a-1', Registered, [line('name', '', 'جنس هادی')]],
    ],
    [
      ProductAttributeRenamedAuditHandler,
      new ProductAttributeRenamed('a-1', 'جنس', 'جنس هادی'),
      [ATTRIBUTE, 'a-1', Edited, [line('name', 'جنس', 'جنس هادی')]],
    ],
    [
      ProductAttributeDeletedAuditHandler,
      new ProductAttributeDeleted('a-1', 'جنس هادی', ['مس', 'CCA']),
      [
        ATTRIBUTE,
        'a-1',
        Deleted,
        [line('name', 'جنس هادی', ''), line('values', 'مس، CCA', '')],
      ],
    ],
    [
      ProductAttributeValueAddedAuditHandler,
      new ProductAttributeValueAdded('a-1', 'جنس هادی', 'مس'),
      [ATTRIBUTE, 'a-1', Edited, [line('value:جنس هادی', '', 'مس')]],
    ],
    [
      ProductAttributeValueRenamedAuditHandler,
      new ProductAttributeValueRenamed('a-1', 'جنس هادی', 'مس', 'مسی'),
      [ATTRIBUTE, 'a-1', Edited, [line('value:جنس هادی', 'مس', 'مسی')]],
    ],
    [
      ProductAttributeValueRemovedAuditHandler,
      new ProductAttributeValueRemoved('a-1', 'جنس هادی', 'مس'),
      [ATTRIBUTE, 'a-1', Edited, [line('value:جنس هادی', 'مس', '')]],
    ],
    [
      ProductFamilyRegisteredAuditHandler,
      new ProductFamilyRegistered(
        'f-1',
        'کابل شبکه',
        ['جنس هادی', 'مارک'],
        ['مارک', 'جنس هادی'],
      ),
      [
        FAMILY,
        'f-1',
        Registered,
        [
          line('name', '', 'کابل شبکه'),
          line('treeOrder', '', 'جنس هادی، مارک'),
          line('nameOrder', '', 'مارک، جنس هادی'),
        ],
      ],
    ],
    [
      ProductFamilyEditedAuditHandler,
      new ProductFamilyEdited(
        'f-1',
        { name: 'کابل', treeOrder: ['الف', 'ب'], nameOrder: ['الف', 'ب'] },
        { name: 'کابل', treeOrder: ['ب', 'الف'], nameOrder: ['الف', 'ب'] },
      ),
      [FAMILY, 'f-1', Edited, [line('treeOrder', 'الف، ب', 'ب، الف')]],
    ],
    [
      ProductFamilyDeletedAuditHandler,
      new ProductFamilyDeleted('f-1', 'کابل شبکه', ['جنس هادی', 'مارک']),
      [
        FAMILY,
        'f-1',
        Deleted,
        [
          line('name', 'کابل شبکه', ''),
          line('treeOrder', 'جنس هادی، مارک', ''),
        ],
      ],
    ],
    [
      ProductFamilyAttributeAddedAuditHandler,
      new ProductFamilyAttributeAdded(
        'f-1',
        'مارک',
        ['جنس هادی'],
        ['جنس هادی', 'مارک'],
      ),
      [
        FAMILY,
        'f-1',
        Edited,
        [line('treeOrder', 'جنس هادی', 'جنس هادی، مارک')],
      ],
    ],
    [
      ProductFamilyAttributeRemovedAuditHandler,
      new ProductFamilyAttributeRemoved('f-1', 'مارک', ['مارک'], []),
      [FAMILY, 'f-1', Edited, [line('treeOrder', 'مارک', '')]],
    ],
  ])('%p tells of %p', async (handler, event, entry) => {
    expect(await recorded(handler, event)).toEqual(entry);
  });

  describe('the allowed values changed', () => {
    it('tell of a list for all branches, a value kept out of names said so', async () => {
      expect(
        await allowedValuesRecorded(
          new ProductFamilyAllowedValuesChanged(
            'f-1',
            'نوع کابل',
            null,
            [],
            [
              { name: 'ساده', showInName: false },
              { name: 'ترکیبی', showInName: true },
            ],
            [],
          ),
        ),
      ).toEqual([
        FAMILY,
        'f-1',
        Edited,
        [
          line(
            'allowedValues:نوع کابل',
            'هیچ‌کدام',
            'ساده (بدون نمایش در نام)، ترکیبی',
          ),
        ],
      ]);
    });

    it('tell of one branch, nothing standing for no list of its own', async () => {
      const copper = { name: '0.52', showInName: true };

      expect(
        await allowedValuesRecorded(
          new ProductFamilyAllowedValuesChanged(
            'f-1',
            'مقطع هادی',
            ['مس', 'ساده'],
            [copper],
            null,
            [],
          ),
        ),
      ).toEqual([
        FAMILY,
        'f-1',
        Edited,
        [line('allowedValues:مقطع هادی:مس › ساده', '0.52', '')],
      ]);
    });

    it('tell of the lists gone with a value no longer allowed', async () => {
      const entry = await allowedValuesRecorded(
        new ProductFamilyAllowedValuesChanged(
          'f-1',
          'جنس هادی',
          null,
          [{ name: 'مس', showInName: true }],
          [],
          [
            {
              attributeName: 'مقطع هادی',
              branch: ['مس'],
              values: [{ name: '0.52', showInName: true }],
            },
          ],
        ),
      );

      expect(entry.at(-1)).toEqual([
        line('allowedValues:جنس هادی', 'مس', 'هیچ‌کدام'),
        line('allowedValues:مقطع هادی:مس', '0.52', ''),
      ]);
    });
  });

  it('are registered', () => {
    expect(EventHandlers).toEqual(
      expect.arrayContaining([
        ProductAttributeRegisteredAuditHandler,
        ProductAttributeRenamedAuditHandler,
        ProductAttributeDeletedAuditHandler,
        ProductAttributeValueAddedAuditHandler,
        ProductAttributeValueRenamedAuditHandler,
        ProductAttributeValueRemovedAuditHandler,
        ProductFamilyRegisteredAuditHandler,
        ProductFamilyEditedAuditHandler,
        ProductFamilyDeletedAuditHandler,
        ProductFamilyAllowedValuesChangedAuditHandler,
        ProductFamilyAttributeAddedAuditHandler,
        ProductFamilyAttributeRemovedAuditHandler,
      ]),
    );
  });
});
