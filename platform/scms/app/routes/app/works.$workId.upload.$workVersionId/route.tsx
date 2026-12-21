import { useCallback, useMemo, useState } from 'react';
import type { Route } from './+types/route';
import {
  withAppScopedContext,
  userHasScope,
  userHasWorkScope,
  dbGetUserWorkRoles,
  findWorkByVersion,
  withValidFormData,
  workVersionCheckNameSchema,
  toggleWorkVersionCheck,
  shouldTrackWorkViewedOnLoader,
} from '@curvenote/scms-server';
import type { AuthorFieldMetadata } from '@curvenote/scms-core';
import {
  MainWrapper,
  PageFrame,
  SectionWithHeading,
  TrackEvent,
  useDeploymentConfig,
  getExtensionCheckServicesFromClientConfig,
  withoutHiddenCheckServices,
  loadCheckMaintenanceByServiceIds,
  resolveUploadCheckLogoUrls,
  CheckMaintenanceProvider,
  capitalize,
  scopes,
  encodeFigureLocator,
  looksLikeUUID,
} from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client';
import { checkServicesForUser } from '../works.$workId/checkServiceVisibility.server';
import { extensions as serverExtensions } from '../../../extensions/server';
import { WorkUploadChecksForm } from './WorkUploadChecksForm';
import { ContinueForm } from './ContinueForm';
import { ManuscriptUploadSection } from './ManuscriptUploadSection';
import { WorkDetailsSections } from './WorkDetailsSections';
import type { WorkDetailsValues } from './WorkDetailsSections';
import { WORK_UPLOAD_CONFIGURATION } from './uploadConfig.server';
import { confirmWorkVersion } from './confirmWorkVersion.server';
import {
  handleWorkVersionEdit,
  parseAuthorFieldMetadata,
  uploadFlowFields,
} from './workVersionEdit.server';
import { loadWorkUploadDetails } from './loadWorkUploadDetails.server';
import { data, redirect, useParams } from 'react-router';
import { CheckSquare } from 'lucide-react';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { useWorkCrumbs } from '../works.$workId/useWorkCrumbs';

/**
 * Zod schema for the intents the route handles itself; every other intent goes to
 * handleWorkVersionEdit, which validates its own fields. force and uploadFlowTrigger stay
 * here only so a bad value is still rejected on every intent.
 */
const WorkUploadActionSchema = zfd.formData({
  intent: zfd.text(z.string().min(1)),
  ...uploadFlowFields,
  authors: zfd.text(z.string()).optional(), // Used by 'confirm-work' intent
  authorMetadata: zfd.text(z.string()).optional(), // Used by 'confirm-work' intent
  thumbnail: zfd.text(z.string()).optional(), // Used by 'confirm-work' intent - selected thumbnail locator
  redirect: zfd.text(z.enum(['true', 'false'])).optional(), // Used by 'confirm-work' intent; default true
  checkName: zfd.text(workVersionCheckNameSchema).optional(), // Used by 'toggle-check' intent
  checked: zfd.text(z.enum(['true', 'false'])).optional(), // Used by 'toggle-check' intent
});

type WorkUploadActionPayload = z.infer<typeof WorkUploadActionSchema>;

function parseAuthorsList(authorsText: string): string[] {
  return authorsText
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a.length > 0);
}

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.works.upload], { redirect: true });
  const { workId, workVersionId } = args.params;

  // A malformed ID can't match a row and invalid bytes (e.g. %00) crash Postgres
  if (!workId || !workVersionId || !looksLikeUUID(workId) || !looksLikeUUID(workVersionId)) {
    throw redirect('/app/works');
  }

  // The feature flag lets a user upload at all; editing this work's version needs a role on it.
  const workRoles = await dbGetUserWorkRoles(ctx.user.id, workId);
  if (!userHasWorkScope({ ...ctx.user, work_roles: workRoles }, scopes.work.id.update, workId)) {
    throw redirect('/app/works');
  }

  // Get the work version
  const work = await findWorkByVersion(workVersionId);

  if (!work || work.id !== workId) {
    throw redirect('/app/works');
  }

  // Authors: use work version's authors only; no default from current user
  const authorsText = work.authors?.length ? work.authors.join(', ') : '';

  if (shouldTrackWorkViewedOnLoader(args.request)) {
    await ctx.trackEvent(TrackEvent.WORK_VIEWED, {
      workId: work.id,
      workVersionId: work.version_id,
      isDraft: work.draft,
      source: 'work-version-upload',
    });
  }

  const details = await loadWorkUploadDetails(ctx, work);

  // Customise title/subtitle by where the user arrived from (from= search param)
  const from = new URL(args.request.url).searchParams.get('from') ?? '';
  const stringReplacements = ctx.getStringReplacements();
  const workLabel = stringReplacements.work;
  const workTitle = capitalize(workLabel);
  const pageCopy: { title: string; subtitle: string } = (() => {
    switch (from) {
      case 'new':
        return {
          title: `Upload a New ${workTitle}`,
          subtitle: `Start a new ${workLabel} by uploading your files`,
        };
      case 'details':
        return {
          title: 'Review and Update',
          subtitle: `Review inherited files and metadata, then update this ${workLabel} version as needed`,
        };
      case 'drafts':
        return {
          title: 'Resume Upload',
          subtitle: 'Continue uploading and complete your draft',
        };
      default:
        return {
          title: `Upload a New ${workTitle}`,
          subtitle: `Start a new ${workLabel} by uploading your files`,
        };
    }
  })();

  const uploadCheckLogoUrls = await resolveUploadCheckLogoUrls(ctx, ctx.$config, serverExtensions);

  // Only the checks this user may be offered (`ExtensionCheckService.scopes`)
  const { visible: uploadCheckServices, hiddenIds: hiddenCheckServiceIds } = checkServicesForUser(
    ctx.$config,
    ctx.user,
    serverExtensions,
  );
  const maintenanceByServiceId = await loadCheckMaintenanceByServiceIds(
    ctx,
    serverExtensions,
    uploadCheckServices.map((service) => service.id),
  );

  const userWithWorkRoles = { ...ctx.user, work_roles: workRoles };
  const hasChecksFeature = userHasScope(ctx.user, scopes.app.works.checks.feature);
  const canDispatchChecks = userHasWorkScope(
    userWithWorkRoles,
    scopes.work.id.checks.dispatch,
    workId,
  );

  return {
    workVersionId: work.version_id,
    cdn: work.cdn!,
    authors: authorsText,
    details,
    uploadConfig: WORK_UPLOAD_CONFIGURATION,
    pageTitle: pageCopy.title,
    pageSubtitle: pageCopy.subtitle,
    stringReplacements,
    hasChecksFeature,
    canDispatchChecks,
    uploadCheckLogoUrls,
    maintenanceByServiceId,
    hiddenCheckServiceIds,
  };
}

export async function action(args: Route.ActionArgs) {
  const baseCtx = await withAppScopedContext(args, [scopes.app.works.upload]);
  const formData = await args.request.formData();
  const { workId, workVersionId } = args.params;

  if (!workId || !workVersionId || !looksLikeUUID(workId) || !looksLikeUUID(workVersionId)) {
    return data(
      { error: { type: 'general', message: 'Work ID and version ID are required' } },
      { status: 400 },
    );
  }

  const workRoles = await dbGetUserWorkRoles(baseCtx.user.id, workId);
  const userWithWorkRoles = { ...baseCtx.user, work_roles: workRoles };

  // Every intent writes to the work version, so the user needs to be able to update the work,
  // and the version has to belong to the work in the URL.
  if (!userHasWorkScope(userWithWorkRoles, scopes.work.id.update, workId)) {
    return data(
      {
        error: { type: 'general', message: 'You do not have permission to edit this work' },
      },
      { status: 403 },
    );
  }
  const version = await findWorkByVersion(workVersionId);
  if (!version || version.id !== workId) {
    return data({ error: { type: 'general', message: 'Work version not found' } }, { status: 404 });
  }

  const rejectCheckDispatch = () =>
    data(
      {
        error: {
          type: 'general',
          message: 'You do not have permission to dispatch checks for this work',
        },
      },
      { status: 403 },
    );

  try {
    WorkUploadActionSchema.parse(formData);
  } catch {
    return data({ error: { type: 'general', message: 'Invalid form data' } }, { status: 400 });
  }

  return withValidFormData(
    WorkUploadActionSchema,
    formData,
    async (payload: WorkUploadActionPayload) => {
      const {
        intent: uploadIntent,
        authors,
        authorMetadata,
        thumbnail: thumbnailLocator,
        redirect: redirectParam,
        checkName,
        checked,
      } = payload;

      // Handle check toggle intent (toggles a single check in metadata)
      if (uploadIntent === 'toggle-check') {
        if (!workVersionId) {
          return data(
            { error: { type: 'general', message: 'Work version ID is required' } },
            { status: 400 },
          );
        }

        if (!checkName) {
          return data(
            { error: { type: 'general', message: 'Check name is required' } },
            { status: 400 },
          );
        }

        const isChecked = checked === 'true';

        if (!userHasWorkScope(userWithWorkRoles, scopes.work.id.checks.dispatch, workId)) {
          return rejectCheckDispatch();
        }
        if (
          isChecked &&
          checkServicesForUser(baseCtx.$config, baseCtx.user, serverExtensions).hiddenIds.includes(
            checkName,
          )
        ) {
          return rejectCheckDispatch();
        }

        if (isChecked) {
          const maintenanceByServiceId = await loadCheckMaintenanceByServiceIds(
            baseCtx,
            serverExtensions,
            [checkName],
          );
          const maintenance = maintenanceByServiceId[checkName];
          if (maintenance?.underMaintenance) {
            return data(
              {
                error: {
                  type: 'maintenance',
                  message: maintenance.message,
                },
              },
              { status: 503 },
            );
          }
        }

        return toggleWorkVersionCheck(workVersionId, checkName, isChecked);
      }

      // Handle confirm-work intent - confirm work and initialize checks
      if (uploadIntent === 'confirm-work') {
        const submittedAuthorMetadata = parseAuthorFieldMetadata(authorMetadata);
        if (authorMetadata && !submittedAuthorMetadata) {
          return data(
            { error: { type: 'general', message: 'Invalid author metadata payload' } },
            { status: 400 },
          );
        }
        const authorsText = !submittedAuthorMetadata ? (authors ?? '').trim() : '';
        const authorsList = authorsText ? parseAuthorsList(authorsText) : [];

        const result = await confirmWorkVersion(
          baseCtx,
          { workId, workVersionId },
          {
            authorMetadata: submittedAuthorMetadata ?? undefined,
            authors: authorsList,
            thumbnail: thumbnailLocator,
          },
        );
        if (!result.ok) {
          const { type, message, details } = result;
          return data({ error: { type, message, details } }, { status: result.status });
        }

        // Redirect unless redirect=false (e.g. when called from manuscript-checks dialog).
        // If at least one check was selected during upload, redirect to /checks so the
        // user can see check progress; otherwise redirect to /details.
        const shouldRedirect = redirectParam !== 'false';
        if (shouldRedirect) {
          const target =
            result.dispatchedChecks.length > 0
              ? `/app/works/${workId}/checks?dispatching=1`
              : `/app/works/${workId}/details`;
          return redirect(target);
        }
        return data({ success: true });
      }

      return handleWorkVersionEdit(
        baseCtx,
        { workId, workVersionId, uploadConfig: WORK_UPLOAD_CONFIGURATION },
        formData,
      );
    },
  );
}

export default function WorksUpload({ loaderData }: Route.ComponentProps) {
  const breadcrumbs = useWorkCrumbs(loaderData.pageTitle);
  const {
    details,
    uploadConfig,
    pageTitle,
    pageSubtitle,
    maintenanceByServiceId,
    hasChecksFeature,
    canDispatchChecks,
  } = loaderData;
  const { metadata, title, authorFieldMetadata, inheritedThumbnail } = details;
  const { workVersionId } = useParams();
  const [selectedThumbnail, setSelectedThumbnail] = useState<string | null>(() =>
    inheritedThumbnail?.key ? encodeFigureLocator(inheritedThumbnail.key) : null,
  );
  const [authorMetadata, setAuthorMetadata] = useState<AuthorFieldMetadata>(authorFieldMetadata);
  const handleDetailsChange = useCallback((values: WorkDetailsValues) => {
    setAuthorMetadata(values.authorMetadata);
    setSelectedThumbnail(values.thumbnail);
  }, []);

  const deploymentConfig = useDeploymentConfig();
  const checkServices = useMemo(
    () =>
      withoutHiddenCheckServices(
        getExtensionCheckServicesFromClientConfig(deploymentConfig, extensions),
        loaderData.hiddenCheckServiceIds,
      ),
    [deploymentConfig, loaderData.hiddenCheckServiceIds],
  );

  return (
    <CheckMaintenanceProvider maintenanceByServiceId={maintenanceByServiceId}>
      <MainWrapper>
        <PageFrame
          wide
          title={pageTitle}
          breadcrumbs={breadcrumbs}
          subtitle={pageSubtitle}
          hasSecondaryNav={false}
          className="max-w-none text-left"
        >
          <ManuscriptUploadSection details={details} uploadConfig={uploadConfig} />
          <WorkDetailsSections details={details} onChange={handleDetailsChange} />
          {hasChecksFeature && canDispatchChecks ? (
            <SectionWithHeading
              heading="Select Checks to Run"
              icon={<CheckSquare className="w-5 h-5" />}
              className="space-y-4 max-w-5xl"
            >
              <p className="text-muted-foreground">
                Choose which checks you'd like to run on your work.
              </p>
              <WorkUploadChecksForm
                enabled={metadata.checks?.enabled || []}
                checkServices={checkServices}
                workVersionId={workVersionId!}
                metadata={metadata}
                uploadCheckLogoUrls={loaderData.uploadCheckLogoUrls}
              />
            </SectionWithHeading>
          ) : null}
          <ContinueForm
            title={title}
            authorMetadata={authorMetadata}
            metadata={metadata}
            checkServices={checkServices}
            selectedThumbnail={selectedThumbnail}
          />
        </PageFrame>
      </MainWrapper>
    </CheckMaintenanceProvider>
  );
}
