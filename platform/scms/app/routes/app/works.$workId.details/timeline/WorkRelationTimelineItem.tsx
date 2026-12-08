import { Link } from 'react-router';
import { Link2 } from 'lucide-react';
import { uriIdentifierHref, workRelationLabel } from '@curvenote/common';
import { DateWithPopover, TimelineItemPlain } from '@curvenote/scms-core';
import type { WorkRelationTimelineRow } from '../../works.$workId/relations.server';

function OtherEnd({ other }: { other: WorkRelationTimelineRow['other'] }) {
  if (other.workId) {
    const title = other.title || 'Untitled work';
    if (other.canOpen) {
      return (
        <Link
          to={`/app/works/${other.workId}`}
          className="font-medium underline underline-offset-2"
        >
          {title}
        </Link>
      );
    }
    // Seen only because it is published: the app page would refuse this viewer, the DOI won't.
    return other.identifierType === 'doi' && other.identifier ? (
      <a
        href={`https://doi.org/${other.identifier}`}
        target="_blank"
        rel="noreferrer"
        className="font-medium underline underline-offset-2"
      >
        {title}
      </a>
    ) : (
      <span className="font-medium">{title}</span>
    );
  }
  if (other.identifier) {
    const href =
      other.identifierType === 'doi'
        ? `https://doi.org/${other.identifier}`
        : other.identifierType === 'uri'
          ? uriIdentifierHref(other.identifier) // only http(s); a javascript: URI reads as text
          : null;
    return href ? (
      <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {other.identifier}
      </a>
    ) : (
      <span>
        {other.identifierType}:{other.identifier}
      </span>
    );
  }
  return <span className="text-muted-foreground">an unnamed work</span>;
}

/**
 * Which version of the other work the edge was made at, and whether that work has moved on since:
 * "at v2, now v4". Whether the relation still holds for the newer version is the reader's call.
 */
function versionNote(other: WorkRelationTimelineRow['other']) {
  if (other.versionNumber == null) return null;
  const movedOn =
    other.latestVersionNumber != null && other.latestVersionNumber > other.versionNumber;
  return (
    <span className="text-muted-foreground">
      (at v{other.versionNumber}
      {movedOn ? `, now v${other.latestVersionNumber}` : ''})
    </span>
  );
}

/** A relation to another work, read from this work's end: "Reviews <work> (at v2, now v4)". */
export function WorkRelationTimelineItem({ relation }: { relation: WorkRelationTimelineRow }) {
  const message = (
    <span className="flex flex-wrap gap-1 items-baseline">
      <span>{workRelationLabel(relation.type, relation.end)}</span>
      <OtherEnd other={relation.other} />
      {versionNote(relation.other)}
      {relation.created_by.display_name ? (
        <span className="text-muted-foreground">
          · linked by {relation.created_by.display_name}
        </span>
      ) : null}
    </span>
  );

  return (
    <TimelineItemPlain
      icon={<Link2 aria-hidden />}
      message={message}
      date={<DateWithPopover date={relation.date_created} />}
    />
  );
}
