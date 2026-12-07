import { StandardBomRegistrationOrder } from '@manufacturing-instructions/domain/value/standard-bom-registration-order';
import { Prisma } from '@prisma/client';

/**
 * Each of these MIs' current standard BOM («جاری») — the newest registered
 * still existing (`StandardBomRegistrationOrder`, the one rule) — by MI id;
 * an MI with none is absent. One query for the lot.
 */
export async function currentStandardBomIdsOf(
  db: Prisma.TransactionClient,
  manufacturingInstructionIds: readonly string[],
): Promise<Map<string, string>> {
  if (manufacturingInstructionIds.length === 0) {
    return new Map();
  }
  const rows = await db.standardBom.findMany({
    where: {
      manufacturingInstructionId: { in: [...manufacturingInstructionIds] },
    },
    select: {
      id: true,
      manufacturingInstructionId: true,
      createdAt: true,
      registrationSequence: true,
    },
  });
  const current = new Map<string, string>();
  for (const miId of new Set(
    rows.map((row) => row.manufacturingInstructionId),
  )) {
    const id = StandardBomRegistrationOrder.currentOf(
      rows
        .filter((row) => row.manufacturingInstructionId === miId)
        .map((row) => ({
          standardBomId: row.id,
          registeredAt: row.createdAt,
          sequence: row.registrationSequence,
        })),
    );
    if (id !== null) {
      current.set(miId, id);
    }
  }
  return current;
}
