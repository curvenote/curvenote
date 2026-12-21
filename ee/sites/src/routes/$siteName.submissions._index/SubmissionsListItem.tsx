import { Link } from 'react-router';
import { ChevronDown } from 'lucide-react';
import {
  summarizeAuthors,
  ui,
  SubmissionVersionTimelineHoverCard,
  submissionVersionsTimelineUrl,
} from '@curvenote/scms-core';
import {
  Collection,
  HasPublishedVersion,
  HasRetractedVersion,
  SubmissionKind,
} from '../../components/Chips.js';
import type { SubmissionsIndexItem } from './types.js';
import { DoiLink } from './DoiLink.js';
import { SubmissionListingDates } from './SubmissionListingDates.js';
import { SubmissionListingTags } from './SubmissionListingTags.js';

const AUTHORS_MAX_DISPLAY = 5;

const SUBMISSION_TIMELINE_TITLE = 'Versions';

interface SubmissionsListItemProps {
  siteName: string;
  item: SubmissionsIndexItem;
  showCollectionChip?: boolean;
  showKindChip?: boolean;
}

export function SubmissionsListItem({
  siteName,
  item,
  showCollectionChip,
  showKindChip,
}: SubmissionsListItemProps) {
  const authorSummary = summarizeAuthors(item.authors, { maxDisplay: AUTHORS_MAX_DISPLAY });
  const fullAuthorList = item.authors.map((author) => author.name).join(', ');
  const versionsUrl = submissionVersionsTimelineUrl(siteName, item.id);
  const submissionUrl = `/app/sites/${siteName}/submissions/${item.id}`;
  const versions = `${item.versionCount} version${item.versionCount === 1 ? '' : 's'}`;

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card px-5 py-4 sm:flex-row sm:gap-4">
      <div className="flex min-w-0 grow flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <Link
            to={submissionUrl}
            className="text-base font-semibold leading-snug text-link hover:underline"
          >
            {item.title || 'Untitled submission'}
          </Link>
          {authorSummary ? (
            <p className="text-sm text-muted-foreground" title={fullAuthorList}>
              {authorSummary}
            </p>
          ) : (
            <p className="text-sm italic text-muted-foreground">No authors listed</p>
          )}
        </div>
        {item.doi ? <DoiLink doi={item.doi} /> : null}
        <div className="flex flex-wrap items-center gap-1.5">
          {showCollectionChip ? <Collection collection={item.collection} /> : null}
          {showKindChip ? (
            <SubmissionKind
              title={(item.kind.content.title ?? item.kind.name) as string}
              description={item.kind.content.title ?? item.kind.name}
            />
          ) : null}
          {item.versionTag ? (
            <SubmissionVersionTimelineHoverCard
              versionsUrl={versionsUrl}
              title={SUBMISSION_TIMELINE_TITLE}
            >
              <ui.VersionTagBadge tag={item.versionTag} disableTooltip />
            </SubmissionVersionTimelineHoverCard>
          ) : null}
          <SubmissionListingTags tags={item.tags} />
        </div>
        <SubmissionListingDates
          datePublished={item.datePublished}
          dateFirstSubmitted={item.dateFirstSubmitted}
          dateLastUpdated={item.dateLastUpdated}
        />
      </div>
      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
        <ui.SubmissionStatusBadge
          status={item.status}
          label={item.statusLabel}
          aria-label={`Status: ${item.statusLabel}`}
        />
        {item.publishedVersion && item.status !== 'PUBLISHED' ? (
          <SubmissionVersionTimelineHoverCard
            versionsUrl={versionsUrl}
            align="end"
            title={SUBMISSION_TIMELINE_TITLE}
          >
            <HasPublishedVersion date={item.publishedVersion.date_created} disableTooltip />
          </SubmissionVersionTimelineHoverCard>
        ) : null}
        {!item.publishedVersion && item.retractedVersion && item.status !== 'RETRACTED' ? (
          <SubmissionVersionTimelineHoverCard
            versionsUrl={versionsUrl}
            align="end"
            title={SUBMISSION_TIMELINE_TITLE}
          >
            <HasRetractedVersion date={item.retractedVersion.date_created} disableTooltip />
          </SubmissionVersionTimelineHoverCard>
        ) : null}
        {item.versionCount > 0 ? (
          <SubmissionVersionTimelineHoverCard
            versionsUrl={versionsUrl}
            align="end"
            side="bottom"
            title={SUBMISSION_TIMELINE_TITLE}
          >
            <Link
              to={`${submissionUrl}/versions`}
              aria-label={`${versions}: show the history`}
              className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {versions}
              <ChevronDown className="size-3.5" aria-hidden />
            </Link>
          </SubmissionVersionTimelineHoverCard>
        ) : null}
      </div>
    </div>
  );
}
