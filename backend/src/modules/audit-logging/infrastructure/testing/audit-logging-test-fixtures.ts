import { DisplayNameProvider, Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { Injectable, NotFoundException } from '@nestjs/common';

import { LegacyAuditEntryDto } from './dto/legacy-audit-entry.dto';

/**
 * State no client can reach any more, set up for an external test runner:
 * an audit entry as an earlier version of the app wrote it — issue #142's
 * standard BOM edit with a `brand` line, which no edit can produce since the
 * brand left the standard BOM. Mounted only at `NODE_ENV=test`
 * (`AuditLoggingTestingModule`).
 *
 * The entry is written as `PrismaAuditLogRepository.record()` writes one —
 * the change lines in the order given as their `position`, no subject — so
 * the list and the details read it like any projected entry. Its actor is
 * the user the username names, by id, and their name is resolved as the
 * projector resolves it (`DisplayNameProvider`). The username is looked up
 * in `app_user` directly: test-harness plumbing, which `identity` offers no
 * port for.
 */
@Injectable()
export class AuditLoggingTestFixtures {
  constructor(
    private readonly prisma: PrismaService,
    private readonly displayNameProvider: DisplayNameProvider,
  ) {}

  async legacyEntry(body: LegacyAuditEntryDto): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { username: body.actorUsername, isDeleted: false },
      select: { id: true },
    });
    if (user === null) {
      throw new NotFoundException(`No user is named ${body.actorUsername}`);
    }
    const actorName = await this.displayNameProvider.getName(
      Identity.fromString(user.id),
    );
    const entry = await this.prisma.auditLogEntry.create({
      data: {
        occurredAt: new Date(body.occurredAt),
        actorId: user.id,
        actorName,
        recordType: body.recordType,
        recordId: body.recordId,
        action: body.action,
        subjectField: null,
        subjectValue: null,
        changes:
          body.changes.length === 0
            ? undefined
            : {
                create: body.changes.map((change, position) => ({
                  position,
                  field: change.field,
                  previousValue: change.previousValue,
                  newValue: change.newValue,
                })),
              },
      },
      select: { id: true },
    });
    return entry.id;
  }
}
