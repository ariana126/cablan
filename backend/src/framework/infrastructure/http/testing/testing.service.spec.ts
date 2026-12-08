import { PostTruncateHook } from '@framework/domain';

import { TunableClock } from '../../clock/tunable-clock';
import { InMemoryEmailOutbox } from '../../email/in-memory-email-outbox';
import { PrismaService } from '../../persistence/prisma.service';
import { TestingService } from './testing.service';

class RecordingHook extends PostTruncateHook {
  constructor(
    private readonly name: string,
    private readonly ran: string[],
  ) {
    super();
  }

  async run(): Promise<void> {
    await Promise.resolve();
    this.ran.push(this.name);
  }
}

function makeSut(hooks: PostTruncateHook[]) {
  const prisma = {
    $queryRaw: () => Promise.resolve([]),
    $executeRawUnsafe: () => Promise.resolve(0),
  } as unknown as PrismaService;
  const clock = new TunableClock();
  return new TestingService(
    prisma,
    clock,
    new InMemoryEmailOutbox(clock),
    hooks,
  );
}

describe('TestingService', () => {
  it('runs every post-truncate hook before the truncate is done', async () => {
    const ran: string[] = [];
    const sut = makeSut([
      new RecordingHook('default admin', ran),
      new RecordingHook('finance test data', ran),
    ]);

    await sut.truncateAll();

    expect(ran).toEqual(['default admin', 'finance test data']);
  });
});
