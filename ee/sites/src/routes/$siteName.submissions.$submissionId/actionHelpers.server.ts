import type { ActionFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient, userHasSiteScope } from '@curvenote/scms-server';
import {
  isSafeSlug,
  looksLikeUUID,
  formatZodError,
  scopes,
  TrackEvent,
} from '@curvenote/scms-core';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { ActivityType } from '@curvenote/scms-db';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { dbAddKindToCollection } from '../../backend/collectionKinds.db.server.js';
import { planKindChange } from './kindChange.js';

/**
 * Whether the ids a form names agree with the URL: a `submission_id` must be the URL's
 * submission and a `site_id` the URL's site. An id the form leaves out is taken from the URL.
 * Every detail intent takes the submission and site from the URL.
 */
export function formIdsMatchUrl(
  ctx: SiteContextWithUser,
  submissionId: string,
  formData: FormData,
): boolean {
  const formSubmissionId = formData.get('submission_id');
  const formSiteId = formData.get('site_id');
  return (
    (formSubmissionId === null || formSubmissionId === submissionId) &&
    (formSiteId === null || formSiteId === ctx.site.id)
  );
}

/** Not found: a submission of another site, or a form id that names another submission or site. */
export function submissionNotFound() {
  return data({ error: 'Submission not found' }, { status: 404 });
}

export async function actionSetPrimarySlug(
  ctx: SiteContextWithUser,
  args: ActionFunctionArgs,
  formData: FormData,
) {
  const slug_id = formData.get('slug_id') as string | null;
  if (slug_id == null) {
    return data({ error: 'invalid slug_id' }, { status: 400 });
  }

  console.log(args.request.method, 'setting slug as primary');
  const prisma = await getPrismaClient();
  // Only a slug of the submission in the URL
  const dbo = await prisma.slug.findFirst({
    where: { id: slug_id, submission_id: args.params.submissionId },
  });
  if (!dbo) return data({ error: 'slug not found' }, { status: 404 });

  try {
    await prisma.$transaction(async (tx) => {
      const timestamp = new Date().toISOString();
      await tx.slug.update({
        where: { id: dbo.id },
        data: {
          primary: true,
          date_modified: timestamp,
        },
        select: { id: true },
      });

      await tx.slug.updateMany({
        where: {
          submission_id: args.params.submissionId,
          id: {
            not: dbo.id,
          },
          primary: true,
        },
        data: {
          primary: false,
          date_modified: timestamp,
        },
      });
    });
  } catch (e: any) {
    return data({ error: 'could not remove slug', message: e.message }, { status: 500 });
  }

  const slugs = await prisma.slug.findMany({
    where: {
      submission_id: args.params.submissionId,
    },
    orderBy: [{ date_created: 'desc' }],
  });

  await ctx.trackEvent(TrackEvent.SUBMISSION_SLUG_SET_AS_PRIMARY, {
    submissionId: args.params.submissionId,
    slugId: slug_id,
    slug: dbo.slug,
  });

  await ctx.analytics.flush();

  return { slugs };
}

export async function actionDeleteSlug(
  ctx: SiteContextWithUser,
  args: ActionFunctionArgs,
  formData: FormData,
) {
  const slug_id = formData.get('slug_id') as string | null;
  if (slug_id == null) {
    return data({ error: 'invalid slug_id' }, { status: 400 });
  }

  console.log(args.request.method, 'removing a slug');

  const prisma = await getPrismaClient();
  // Only a slug of the submission in the URL
  const dbo = await prisma.slug.findFirst({
    where: { id: slug_id, submission_id: args.params.submissionId },
  });
  if (!dbo) return data({ error: 'slug not found' }, { status: 404 });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.slug.delete({
        where: { id: dbo.id },
        select: { id: true },
      });

      if (dbo.primary) {
        // reassign primary to this submission's most recent slug
        const mostRecent = await tx.slug.findFirst({
          where: { submission_id: dbo.submission_id },
          orderBy: { date_created: 'desc' },
        });
        if (mostRecent) {
          await tx.slug.update({
            where: { id: mostRecent?.id },
            data: { primary: true, date_modified: new Date().toISOString() },
            select: { id: true },
          });
        } // else there are no more slugs
      }
    });
  } catch (e: any) {
    return data({ error: 'could not remove slug', message: e.message }, { status: 500 });
  }

  const slugs = await prisma.slug.findMany({
    where: {
      submission_id: args.params.submissionId,
    },
    orderBy: [{ date_created: 'desc' }],
  });

  await ctx.trackEvent(TrackEvent.SUBMISSION_SLUG_DELETED, {
    submissionId: args.params.submissionId,
    slugId: slug_id,
    slug: dbo.slug,
    wasPrimary: dbo.primary,
  });

  await ctx.analytics.flush();

  return { slugs };
}

export async function actionAddSlug(
  ctx: SiteContextWithUser,
  args: ActionFunctionArgs,
  formData: FormData,
) {
  const slug = formData.get('slug') as string | null;

  if (slug == null) {
    return data({ error: 'missing slug' }, { status: 400 });
  }
  if (slug.length < 6) {
    return data({ error: `stub too short, ${slug.length} chars (min 6)` }, { status: 400 });
  }
  if (slug.length > 64) {
    return data({ error: `stub too long, ${slug.length} chars (max 64)` }, { status: 400 });
  }

  // The submission and site are the URL's; a form id that names another is not found
  const submissionId = args.params.submissionId!;
  if (!formIdsMatchUrl(ctx, submissionId, formData)) return submissionNotFound();
  const siteId = ctx.site.id;

  const prisma = await getPrismaClient();
  const exists = await prisma.slug.findFirst({
    where: {
      slug,
      site: {
        id: siteId,
      },
    },
  });

  if (exists) {
    if (exists.submission_id !== submissionId) {
      return data({
        error: 'slug already in use on another submission',
        submission_id: exists.submission_id,
        slug,
      });
    }
    return data({ error: 'slug already in use here', slug });
  }

  if (looksLikeUUID(slug)) {
    return data({ error: 'cannot use uuids as slugs' }, { status: 400 });
  }
  if (!isSafeSlug(slug)) {
    return data(
      { error: 'invalid characters in slug (use alphanumeric, "-", "_" or "." only)' },
      { status: 400 },
    );
  }
  const isWork = await prisma?.work.findUnique({ where: { id: slug } });
  const isSubmission = await prisma?.submission.findUnique({ where: { id: slug } });
  if (isWork || isSubmission) {
    return data({ error: 'cannot set slug as ', slug });
  }

  const slugs = await prisma.$transaction(async (tx) => {
    const timestamp = new Date().toISOString();
    await tx.slug.create({
      data: {
        id: uuidv7(),
        slug,
        date_created: timestamp,
        date_modified: timestamp,
        submission: {
          connect: {
            id: submissionId,
          },
        },
        site: {
          connect: {
            id: siteId,
          },
        },
        primary: true,
      },
      select: { id: true },
    });

    await tx.slug.updateMany({
      where: {
        submission_id: submissionId,
        slug: {
          not: slug,
        },
        primary: true,
      },
      data: {
        primary: false,
      },
    });

    return tx.slug.findMany({
      where: { submission_id: submissionId },
      orderBy: [{ date_created: 'desc' }],
    });
  });

  await ctx.trackEvent(TrackEvent.SUBMISSION_SLUG_ADDED, {
    submissionId: submissionId,
    slug: slug,
  });

  await ctx.analytics.flush();

  return { slugs };
}

export async function actionSetKind(
  ctx: SiteContextWithUser,
  submissionId: string,
  formData: FormData,
) {
  const setKindSchema = zfd.formData({
    kind_id: zfd.text(z.uuid()),
    collection_id: zfd.text(z.uuid()),
    allow_in_collection: zfd.checkbox({ trueValue: 'true' }),
  });

  let payload;
  try {
    payload = setKindSchema.parse(formData);
  } catch (e: any) {
    console.error(`Invalid form data ${e}`);
    return data({ error: formatZodError(e) }, { status: 400 });
  }

  const { kind_id, collection_id, allow_in_collection } = payload;

  const prisma = await getPrismaClient();
  const kind = await prisma.submissionKind.findFirst({
    where: { id: kind_id, site_id: ctx.site.id },
    select: { collections: { where: { collection_id }, select: { id: true } } },
  });
  if (!kind) return data({ error: 'Submission kind not found.' }, { status: 404 });

  const plan = planKindChange({
    inCollection: kind.collections.length > 0,
    allow: allow_in_collection,
    canUpdateCollection: userHasSiteScope(ctx.user, scopes.site.collections.update, ctx.site.id),
  });
  if (!plan.ok) {
    return data({ error: plan.error }, { status: plan.status });
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const submission = await tx.submission.update({
        where: { id: submissionId, site_id: ctx.site.id, collection_id },
        data: {
          kind_id: kind_id,
          date_modified: new Date().toISOString(),
        },
        include: {
          kind: true,
        },
      });
      if (plan.allowInCollection) {
        await dbAddKindToCollection(tx, {
          kindId: kind_id,
          collectionId: collection_id,
          userId: ctx.user.id,
        });
      }
      return submission;
    });
  } catch (e: any) {
    if (e?.code === 'P2025') {
      return data(
        { error: 'This submission moved to another collection. Reload the page and try again.' },
        { status: 409 },
      );
    }
    throw e;
  }

  await ctx.trackEvent(TrackEvent.SUBMISSION_KIND_CHANGED, {
    submissionId,
    kindId: kind_id,
    kindName: updated.kind.name,
    collectionId: collection_id,
    allowedInCollection: plan.allowInCollection,
  });

  await ctx.analytics.flush();

  return { kindName: updated.kind.name, kindId: updated.kind.id };
}

export async function actionSetCollection(
  ctx: SiteContextWithUser,
  args: ActionFunctionArgs,
  formData: FormData,
) {
  const setKindSchema = zfd.formData({
    submission_id: zfd.text(z.uuid()),
    collection_id: zfd.text(z.uuid()),
  });

  let payload;
  try {
    payload = setKindSchema.parse(formData);
  } catch (e: any) {
    console.error(`Invalid form data ${e}`);
    console.error(e);
    return data({ error: formatZodError(e) }, { status: 400 });
  }

  const { collection_id } = payload;
  // The submission is the URL's, on the URL's site; a form id that names another is not found
  const submission_id = args.params.submissionId!;
  if (!formIdsMatchUrl(ctx, submission_id, formData)) return submissionNotFound();

  const prisma = await getPrismaClient();
  // Only a collection of the site in the URL
  const dbo = await prisma.collection.findFirst({
    where: { id: collection_id, site_id: ctx.site.id },
    include: {
      kindsInCollection: true,
    },
  });
  if (!dbo) return data({ error: 'collection not found' }, { status: 404 });

  const updated = await prisma.submission.update({
    where: { id: submission_id, site_id: ctx.site.id },
    data: {
      collection_id,
      date_modified: new Date().toISOString(),
    },
    include: {
      collection: true,
    },
  });

  await ctx.trackEvent(TrackEvent.SUBMISSION_COLLECTION_CHANGED, {
    submissionId: submission_id,
    collectionId: collection_id,
    collectionName: updated.collection.name,
  });

  await ctx.analytics.flush();

  return { collection: updated.collection };
}

export async function actionUpdateDatePublished(
  ctx: SiteContextWithUser,
  args: ActionFunctionArgs,
  formData: FormData,
  userId: string,
) {
  const updateDatePublishedSchema = zfd.formData({
    date_published: zfd.text(z.iso.date()),
    submission_id: zfd.text(z.uuid()),
  });

  let payload;
  try {
    payload = updateDatePublishedSchema.parse(formData);
  } catch (e: any) {
    console.error(`Invalid form data ${e}`);
    console.error(e);
    return data({ error: formatZodError(e) }, { status: 400 });
  }

  const { date_published } = payload;
  // The submission is the URL's, on the URL's site; a form id that names another is not found
  const submission_id = args.params.submissionId!;
  if (!formIdsMatchUrl(ctx, submission_id, formData)) return submissionNotFound();

  const prisma = await getPrismaClient();
  const dbo = await prisma.submission.findFirst({
    where: { id: submission_id, site_id: ctx.site.id },
  });
  if (!dbo) return data({ error: 'submission not found' }, { status: 404 });

  const updated = await prisma.$transaction(async (tx) => {
    const timestamp = new Date().toISOString();
    const sub = await tx.submission.update({
      where: { id: submission_id },
      data: {
        date_published,
        date_modified: timestamp,
      },
    });

    await tx.activity.create({
      data: {
        id: uuidv7(),
        date_created: timestamp,
        date_modified: timestamp,
        activity_by: {
          connect: {
            id: userId,
          },
        },
        submission: {
          connect: {
            id: submission_id,
          },
        },
        activity_type: ActivityType.SUBMISSION_DATE_CHANGE,
        date_published,
      },
      select: { id: true },
    });

    return sub;
  });

  await ctx.trackEvent(TrackEvent.SUBMISSION_DATE_PUBLISHED_CHANGED, {
    submissionId: submission_id,
    datePublished: date_published,
  });

  await ctx.analytics.flush();

  return { date_published: updated.date_published };
}
