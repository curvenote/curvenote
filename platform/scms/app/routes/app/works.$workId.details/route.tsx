import { useRouteLoaderData } from 'react-router';
import {
  getBrandingFromMetaMatches,
  joinPageTitle,
  getExtensionTimelineItemsFromClientConfig,
  useDeploymentConfig,
} from '@curvenote/scms-core';
import type { MetaFunction } from 'react-router';
import type { WorkDTO } from '@curvenote/common';
import type { Workflow, ExtensionTimelineItemDescriptor } from '@curvenote/scms-core';
import { WorkVersionTimeline } from './WorkVersionTimeline';
import { WorkDetailsTopBar } from './WorkDetailsTopBar';
import { ArchivedBadge, WorkActionsMenu } from './WorkArchiveControls';
import { WorkDetailsContentCard } from './WorkDetailsContentCard';
import { SubmittedToBar } from './SubmittedToBar';
import { WorkContentKinds } from './WorkContentKinds';
import { SubmitToVenueDialog } from './SubmitToVenueDialog';
import type { WorkRelationTimelineRow } from '../works.$workId/relations.server';
import type {
  SubmissionWithVersionsAndSite,
  SubmitToVenue,
  WorkVersionContentCardData,
  WorkVersionForDetailsClient,
} from '../works.$workId/types';
import type { WorkActivityRow, CheckServiceRunRow } from '../works.$workId/db.server';
import type { LinkedJobsByWorkVersionId } from './types';
import { extensions } from '../../../extensions/client';
import { useClientCheckServices } from '../works.$workId/useClientCheckServices';

type WorkUser = {
  id: string;
  display_name: string | null;
  email: string | null;
  work_roles: string[];
};

type LoaderData = {
  userScopes: string[];
  canDispatchChecks: boolean;
  workflows: Record<string, Workflow>;
  work: WorkDTO;
  versions: WorkVersionForDetailsClient[];
  webVersionPreviewSignatures: Record<string, string>;
  canPreviewWebVersion: boolean;
  canGenerateWebVersion: boolean;
  canRetryWebConversion: boolean;
  extensionTimelineDescriptors: ExtensionTimelineItemDescriptor[];
  submissions: SubmissionWithVersionsAndSite[];
  linkedJobsByWorkVersionId: Promise<LinkedJobsByWorkVersionId>;
  workOwnerName: string | null;
  activities: WorkActivityRow[];
  relations: WorkRelationTimelineRow[];
  checkServiceRunsByWorkVersionId: Record<string, CheckServiceRunRow[]>;
  canUpload: boolean;
  canResumeDraft: boolean;
  resumeDraftVersionId?: string;
  resumeDraftUploadPath?: string;
  latestNonDraftContentCard: WorkVersionContentCardData | null;
  users: WorkUser[];
  canSubmitToSite: boolean;
  submitToVenue: SubmitToVenue;
  hasArchiveFeature: boolean;
  canArchive: boolean;
  archived: boolean;
};

export const meta: MetaFunction<() => LoaderData> = ({ matches, data }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle(data?.work?.title, 'Work Details', branding.title) }];
};

export default function WorkDetailRoute() {
  const {
    userScopes,
    canDispatchChecks,
    workflows,
    work,
    versions,
    webVersionPreviewSignatures,
    canPreviewWebVersion,
    canGenerateWebVersion,
    canRetryWebConversion,
    submissions,
    linkedJobsByWorkVersionId,
    workOwnerName,
    activities,
    relations,
    checkServiceRunsByWorkVersionId,
    canUpload,
    canResumeDraft,
    resumeDraftVersionId,
    resumeDraftUploadPath,
    latestNonDraftContentCard,
    users,
    canSubmitToSite,
    submitToVenue,
    extensionTimelineDescriptors,
    hasArchiveFeature,
    canArchive,
    archived,
  } = useRouteLoaderData('routes/app/works.$workId/route') as LoaderData;

  const deploymentConfig = useDeploymentConfig();
  const checkServices = useClientCheckServices();
  const registeredTimelineItems = getExtensionTimelineItemsFromClientConfig(
    deploymentConfig,
    extensions,
  );

  const workBasePath = `/app/works/${work.id}`;
  const basePath = `/app/works/${work.id}`;

  return (
    <div
      className="relative w-full py-16 px-4 xl:mt-0 xl:py-[56px] xl:pr-8 2xl:pr-16 xl:pl-10 2xl:pl-16"
      data-name="page-frame"
    >
      <div className="space-y-12">
        <WorkDetailsTopBar
          workId={work.id}
          users={users}
          uploadProps={{
            canUpload,
            workBasePath,
            canResumeDraft,
            resumeDraftVersionId,
            resumeDraftUploadPath,
          }}
          actions={
            <>
              {hasArchiveFeature && archived ? <ArchivedBadge /> : null}
              {canArchive ? (
                <WorkActionsMenu workBasePath={workBasePath} archived={archived} />
              ) : null}
            </>
          }
        />
        <div className="space-y-1">
          <WorkDetailsContentCard version={latestNonDraftContentCard} />
          <SubmittedToBar submissions={submissions} workflows={workflows} basePath={basePath}>
            <SubmitToVenueDialog
              basePath={basePath}
              canSubmitToSite={canSubmitToSite}
              submitToVenue={submitToVenue}
            />
          </SubmittedToBar>
          {latestNonDraftContentCard && latestNonDraftContentCard.contentKinds.length > 0 && (
            <div className="flex justify-end pt-3">
              <WorkContentKinds
                kinds={latestNonDraftContentCard.contentKinds}
                filesUrl={`${basePath}/files`}
              />
            </div>
          )}
        </div>
        <div>
          <WorkVersionTimeline
            workId={work.id}
            versions={versions}
            webVersionPreviewSignatures={webVersionPreviewSignatures}
            canPreviewWebVersion={canPreviewWebVersion}
            canGenerateWebVersion={canGenerateWebVersion}
            canRetryWebConversion={canRetryWebConversion}
            workflows={workflows}
            workOwnerName={workOwnerName}
            basePath={basePath}
            userScopes={userScopes}
            hasArchiveFeature={hasArchiveFeature}
            canDispatchChecks={canDispatchChecks}
            linkedJobsByWorkVersionId={linkedJobsByWorkVersionId}
            activities={activities}
            relations={relations}
            checkServiceRunsByWorkVersionId={checkServiceRunsByWorkVersionId}
            checkServices={checkServices}
            registeredTimelineItems={registeredTimelineItems}
            extensionTimelineDescriptors={extensionTimelineDescriptors}
          />
        </div>
      </div>
    </div>
  );
}
