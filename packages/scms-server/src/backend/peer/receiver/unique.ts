import { Prisma } from '@curvenote/scms-db';

type Constraint = { index?: string; fields?: string[] };

type ViolationMeta = {
  target?: string | string[];
  driverAdapterError?: { cause?: { constraint?: Constraint } };
};

export function isUniqueViolation(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function named(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return value ?? null;
}

export function uniqueConstraintOf(error: unknown): string | null {
  if (!isUniqueViolation(error)) {
    return null;
  }
  const meta = (error.meta ?? {}) as ViolationMeta;
  const constraint = meta.driverAdapterError?.cause?.constraint;
  return named(constraint?.index) ?? named(constraint?.fields) ?? named(meta.target);
}
