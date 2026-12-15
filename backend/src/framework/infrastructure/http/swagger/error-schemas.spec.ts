import { DEPENDENT_KINDS } from '../../../application/dependents/record-reference';
import { RecordHasDependentsSchema } from './error-schemas';

// The frontend's client is generated from these enums, so a kind missing
// here is a kind its types cannot name.
describe('RecordHasDependentsSchema', () => {
  it('documents every dependent kind, in the order a refusal lists them', () => {
    const { dependents } = RecordHasDependentsSchema.properties as unknown as {
      dependents: { items: { properties: { kind: { enum: string[] } } } };
    };

    expect(dependents.items.properties.kind.enum).toEqual([...DEPENDENT_KINDS]);
  });

  // Written out by hand, unlike the kinds: a record type missing here is one
  // the frontend's types cannot name either.
  it.each([
    'ProductFolder',
    // Issue #149.
    'ProductFamily',
    'ProductAttribute',
    'ProductAttributeValue',
  ])('documents %s as a record type', (type) => {
    const { recordType } = RecordHasDependentsSchema.properties as unknown as {
      recordType: { enum: string[] };
    };

    expect(recordType.enum).toContain(type);
  });

  // ADR 0011: an MI is refused as a record in use like any other.
  it('documents the manufacturing instruction as a record type', () => {
    const { recordType } = RecordHasDependentsSchema.properties as unknown as {
      recordType: { enum: string[] };
    };

    expect(recordType.enum).toContain('ManufacturingInstruction');
  });
});
