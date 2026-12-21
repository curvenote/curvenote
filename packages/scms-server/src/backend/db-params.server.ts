/**
 * Postgres text columns reject the NUL byte (error 22021, `invalid byte sequence for
 * encoding "UTF8": 0x00`). A lookup value holding one can never match a stored row, so a
 * `dbGet*` helper can answer a miss instead of letting Prisma throw a
 * `PrismaClientKnownRequestError` (a 500 that leaks the error class, query and SQLSTATE).
 */
export function paramContainsNulByte(value: string): boolean {
  return value.includes('\0');
}
