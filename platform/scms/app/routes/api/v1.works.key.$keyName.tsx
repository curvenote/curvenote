import type { LoaderFunctionArgs } from 'react-router';
import { work } from '@curvenote/scms-core';
import { withAPISecureContext, getPrismaClient, requireScopes } from '@curvenote/scms-server';

export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withAPISecureContext(args);
  // Every role that reaches this route holds work:list
  if (!ctx.authorized.handshake) requireScopes(ctx.user, [work.list]);
  const { keyName } = args.params;
  const prisma = await getPrismaClient();
  const count = await prisma.work.count({ where: { key: keyName } });
  if (count === 0) return Response.json({ exists: false });
  return Response.json({ exists: true });
}
