import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { DOI_AUTHOR_TYPE, isDoiContentType, scopes } from '@curvenote/scms-core';
import {
  getPrismaClient,
  userHasScope,
  userHasSiteScope,
  type SiteContextWithUser,
} from '@curvenote/scms-server';
import { dbSaveAuthorTypes } from '../../backend/doi/authorTypes.db.server.js';
import type { DoiDeps } from '../../backend/doi/types.js';
import { registrationCredentialsFromConfig } from '../../backend/registration/config.server.js';
import { enableKindForRegistration } from '../../backend/registration/enableKind.server.js';
import { startRegistration } from '../../backend/registration/start.server.js';

export type RegisterDoiActionData = { info?: string; error?: string };

const registerDoiSchema = zfd.formData({
  author_types: zfd
    .json(
      z
        .array(
          z.object({
            name: z.string().refine((name) => name.trim() !== ''),
            type: z.enum(DOI_AUTHOR_TYPE),
          }),
        )
        .max(500),
    )
    .optional(),
});

/**
 * Register (and Retry) on the DOI row. A `content_type` first turns DOIs on for the submission's
 * kind as that type; an `expected_content_type` is the kind's type the admin reviewed. Either way
 * the registration refuses if the kind no longer has that type.
 */
export async function actionRegisterDoi(
  ctx: SiteContextWithUser,
  submissionId: string,
  formData: FormData,
) {
  if (!userHasSiteScope(ctx.user, scopes.site.doi.register, ctx.site.id)) {
    return data(
      { error: 'You do not have permission to register DOIs on this site.' },
      { status: 403 },
    );
  }
  if (!userHasScope(ctx.user, scopes.app.sites.doi.feature)) {
    return data({ error: 'DOI registration is not available for this account.' }, { status: 403 });
  }
  const contentType = formData.get('content_type');
  if (contentType !== null && !isDoiContentType(contentType)) {
    return data({ error: 'Choose a valid DOI type.' }, { status: 400 });
  }
  const expectedContentType = formData.get('expected_content_type');
  if (expectedContentType !== null && !isDoiContentType(expectedContentType)) {
    return data({ error: 'Choose a valid DOI type.' }, { status: 400 });
  }
  const form = registerDoiSchema.safeParse(formData);
  if (!form.success) {
    return data({ error: 'Choose a person or an organization for each author.' }, { status: 400 });
  }
  if (contentType && !userHasSiteScope(ctx.user, scopes.site.doi.configure, ctx.site.id)) {
    return data(
      { error: 'You do not have permission to turn on DOIs for this kind.' },
      { status: 403 },
    );
  }
  let deps: DoiDeps;
  try {
    deps = {
      prisma: await getPrismaClient(),
      creds: registrationCredentialsFromConfig(ctx.$config),
    };
  } catch (error: any) {
    console.error('[doi]', error?.message);
    return data(
      { error: 'DOI registration is not configured on this deployment.' },
      { status: 500 },
    );
  }
  if (contentType) {
    const enabled = await enableKindForRegistration(deps, {
      siteId: ctx.site.id,
      submissionId,
      actor: {
        userId: ctx.user.id,
        canManageDoiRoles: userHasScope(ctx.user, scopes.system.doi.roles.manage),
      },
      contentType,
    });
    if (!enabled.ok) {
      return data({ error: enabled.error }, { status: enabled.status });
    }
  }
  await dbSaveAuthorTypes(deps.prisma, ctx.site.id, form.data.author_types ?? []);
  const result = await startRegistration(ctx, deps, {
    siteId: ctx.site.id,
    submissionId,
    userId: ctx.user.id,
    contentType: contentType ?? expectedContentType ?? undefined,
  });
  if (!result.ok) {
    const details = (result.issues ?? [])
      .filter((issue) => issue.severity === 'blocking')
      .map((issue) => issue.message);
    return data({ error: [result.error, ...details].join(' ') }, { status: result.status });
  }
  return data({ info: `DOI registration started for ${result.doi}.` });
}
