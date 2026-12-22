import { Prisma } from '@prisma/client';

/** A unique or primary key was already taken: another write inserted the row first. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
