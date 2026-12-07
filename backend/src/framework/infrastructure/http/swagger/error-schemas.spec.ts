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
  it('documents the product tree folder as a record type', () => {
    const { recordType } = RecordHasDependentsSchema.properties as unknown as {
      recordType: { enum: string[] };
    };

    expect(recordType.enum).toContain('ProductFolder');
  });

  // ADR 0011: an MI is refused as a record in use like any other.
  it('documents the manufacturing instruction as a record type', () => {
    const { recordType } = RecordHasDependentsSchema.properties as unknown as {
      recordType: { enum: string[] };
    };

    expect(recordType.enum).toContain('ManufacturingInstruction');
  });
});
