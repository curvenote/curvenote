import { data } from 'react-router';
import type { Prisma } from '@curvenote/scms-db';
import type { AuthorFieldMetadata, MystFrontmatterWithAuthors } from '@curvenote/scms-core';
import {
  authorFieldToMystFrontmatter,
  deriveWorkVersionAuthors,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../prisma.server.js';

/**
 * Update the work version title field directly
 */
export async function updateWorkVersionTitle(workVersionId: string, title: string) {
  try {
    const prisma = await getPrismaClient();

    await prisma.workVersion.update({
      where: { id: workVersionId },
      data: {
        title,
        date_modified: new Date().toISOString(),
      },
      select: { id: true },
    });

    return { success: true };
  } catch (error: any) {
    console.error('Failed to update work version title:', error);
    return data(
      {
        error: {
          type: 'general',
          message: 'Failed to update title',
          details: { workVersionId, error: error.message },
        },
      },
      { status: 500 },
    );
  }
}

/**
 * Update the work version authors array (comma-separated string parsed to list)
 */
export async function updateWorkVersionAuthors(workVersionId: string, authorsText: string) {
  try {
    const prisma = await getPrismaClient();
    const authors = authorsText
      .split(',')
      .map((a) => a.trim())
      .filter((a) => a.length > 0);

    await prisma.workVersion.update({
      where: { id: workVersionId },
      data: {
        authors,
        date_modified: new Date().toISOString(),
      },
      select: { id: true },
    });

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to update work version authors:', error);
    return data(
      {
        error: {
          type: 'general',
          message: 'Failed to update authors',
          details: { workVersionId, error: message },
        },
      },
      { status: 500 },
    );
  }
}

/**
 * Update structured MyST author/affiliation metadata and keep WorkVersion projections in sync.
 */
export async function updateWorkVersionAuthorMetadata(
  workVersionId: string,
  authorMetadata: AuthorFieldMetadata,
) {
  try {
    const prisma = await getPrismaClient();
    const current = await prisma.workVersion.findUnique({
      where: { id: workVersionId },
      select: { metadata: true },
    });
    const metadata =
      current?.metadata && typeof current.metadata === 'object' && !Array.isArray(current.metadata)
        ? (current.metadata as Record<string, unknown>)
        : {};
    const existingFrontmatter = metadata['frontmatter.myst'];
    const frontmatter = authorFieldToMystFrontmatter(authorMetadata, existingFrontmatter);
    const authors = deriveWorkVersionAuthors(frontmatter.authors ?? []);

    await prisma.workVersion.update({
      where: { id: workVersionId },
      data: {
        authors,
        author_details: (frontmatter.authors ?? []) as Prisma.InputJsonValue[],
        metadata: {
          ...metadata,
          'frontmatter.myst': frontmatter,
        } as Prisma.InputJsonValue,
        date_modified: new Date().toISOString(),
      },
      select: { id: true },
    });

    return {
      success: true,
      authors,
      author_details: frontmatter.authors,
      frontmatter: frontmatter as MystFrontmatterWithAuthors,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to update work version author metadata:', error);
    return data(
      {
        error: {
          type: 'general',
          message: 'Failed to update author metadata',
          details: { workVersionId, error: message },
        },
      },
      { status: 500 },
    );
  }
}
