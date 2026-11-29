import { Identity, toAsciiDigits } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { RegisterManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/register-manufacturing-instruction/register-manufacturing-instruction.command';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';

import { LegacyStandardBomDto } from './dto/legacy-standard-bom.dto';

/**
 * State no client can reach any more (issue #142), set up for an external
 * test runner: a standard BOM as it stood before its brand moved into its
 * product's name. Mounted only at `NODE_ENV=test`
 * (`ManufacturingInstructionsTestingModule`).
 *
 * It is registered exactly as `POST /standard-boms` registers one — the
 * product's snapshots, the composition cloned, its audit entry — and then
 * given its brand in `legacy_brand`, the column only the
 * `brand_into_product_name` carry-over reads. The brand's digits are stored
 * in English, as the old `Brand` value object stored them.
 */
@Injectable()
export class ManufacturingInstructionsTestFixtures {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly prisma: PrismaService,
  ) {}

  async legacyStandardBom(body: LegacyStandardBomDto): Promise<string> {
    const registered = await this.commandBus.execute<
      RegisterManufacturingInstructionCommand,
      ManufacturingInstructionReadModel
    >(
      new RegisterManufacturingInstructionCommand(
        Identity.fromString(body.productId),
        MiCode.fromString(body.miCode),
        StandardLength.of(body.standardLength),
        body.active,
        body.description,
        body.components,
      ),
    );
    // Raw SQL, so `updated_at` stays as the registration left it.
    await this.prisma.$executeRaw`
      UPDATE "standard_bom" SET "legacy_brand" = ${toAsciiDigits(body.brand)}
      WHERE "id" = ${registered.id}`;
    return registered.id;
  }
}
