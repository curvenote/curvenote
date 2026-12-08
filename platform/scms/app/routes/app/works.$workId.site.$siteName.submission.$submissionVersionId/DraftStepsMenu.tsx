import { useRouteLoaderData } from 'react-router';
import { useSideNav } from '@curvenote/app-shell';
import { FormStepsNav, missingChecks, SiteMark, ui } from '@curvenote/scms-core';
import type { loader as workLayoutLoader } from '../works.$workId/route';
import { useWorkVersion } from '../works.$workId/useWorkVersion';
import type { DraftLoaderData } from './draft.server';
import { draftHref } from './draftHref';
import type { SubmissionSite } from './SubmissionSiteHeader';
import { workVersionLabel } from './workVersionLabel';

type SiteVisualMetadata = { logo?: string; logo_dark?: string };

type DraftMenuHeaderProps = { site: SubmissionSite; versionLabel: string };

function DraftMenuHeader({ site, versionLabel }: DraftMenuHeaderProps) {
  const { folded } = useSideNav();
  const metadata = (site.metadata ?? {}) as SiteVisualMetadata;
  if (folded) {
    return null;
  }
  return (
    <div className="flex gap-3 items-center px-3 pb-3 border-b border-border">
      <SiteMark
        title={site.title}
        logo={metadata.logo}
        logo_dark={metadata.logo_dark}
        className="w-10 h-10"
      />
      <div className="flex-1 min-w-0 leading-tight">
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-sm font-semibold">{site.title}</span>
          <ui.Badge variant="outline">Draft</ui.Badge>
        </div>
        {versionLabel && (
          <div className="mt-0.5 text-xs text-muted-foreground">Work version {versionLabel}</div>
        )}
      </div>
    </div>
  );
}

type DraftBackWork = { id: string; title?: string };
type DraftBackLink = { label: string; url: string };

function draftBackLink(work: DraftBackWork, versions: { draft: boolean }[]): DraftBackLink {
  if (versions.length > 0 && versions.every(({ draft }) => draft)) {
    return { label: 'Works', url: '/app/works' };
  }
  return { label: work.title || 'Untitled work', url: `/app/works/${work.id}` };
}

type DraftStepsMenuProps = { data: DraftLoaderData };

export function DraftStepsMenu({ data }: DraftStepsMenuProps) {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const { workVersion, versionNumber, workVersionNumberById } = useWorkVersion(data.workVersionId);
  let versionLabel = workVersionLabel({ versionNumber, date: workVersion?.date_created });
  if (data.lane === 'new-version') {
    const draftNumber = versionNumber ?? Object.keys(workVersionNumberById).length + 1;
    versionLabel = `${draftNumber} · Draft`;
  }
  return (
    <FormStepsNav
      steps={data.template.steps}
      currentStep={data.stepIndex}
      stepHref={(index) => draftHref(data, index)}
      header={<DraftMenuHeader site={data.site} versionLabel={versionLabel} />}
      back={draftBackLink(layout?.work ?? { id: data.workId }, layout?.versions ?? [])}
      missingCount={missingChecks(data.checksRows).length}
    />
  );
}
