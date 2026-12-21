import { useState } from 'react';
import { ChevronDown, ExternalLink, FileText, Package } from 'lucide-react';
import { workContainsMyst, isMystCdnContentSource, ui } from '@curvenote/scms-core';
import type { WorkVersionForDetailsClient } from '../works.$workId/types';
import { getFileLabel, getVersionFiles } from '../works.$workId/versionFiles';
import { MystPackageAccordion } from '../works.$workId/MystPackageAccordion';

export function authorsSummary(authors: string[]): string {
  if (authors.length <= 2) return authors.join(', ');
  return `${authors.slice(0, 2).join(', ')}, +${authors.length - 2} more`;
}

type SubmittedWorkCardProps = {
  workVersion: WorkVersionForDetailsClient;
  versionNumber: number;
  label?: string;
  doi: string | null;
  publishedArticleUrl: string | null;
};

export function SubmittedWorkCard({
  workVersion,
  versionNumber,
  label = 'Submitted work',
  doi,
  publishedArticleUrl,
}: SubmittedWorkCardProps) {
  const [showFiles, setShowFiles] = useState(false);
  const files = Object.entries(getVersionFiles(workVersion));
  const isMyst = isMystCdnContentSource(workVersion.contains);
  const EmptyIcon = isMyst ? Package : FileText;
  const showMystPackage = workContainsMyst(workVersion);
  return (
    <ui.Card className="gap-0 py-0 rounded-lg divide-y">
      <div className="flex gap-4 justify-between items-start p-5">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
            {label} · v{versionNumber}
          </p>
          <h3 className="text-xl font-semibold">{workVersion.title}</h3>
          <p className="text-sm text-muted-foreground">
            {authorsSummary(workVersion.authors ?? [])}
          </p>
          {doi && (
            <a
              href={`https://doi.org/${encodeURIComponent(doi)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex gap-1 items-center font-mono text-sm text-muted-foreground hover:text-foreground hover:underline"
            >
              {doi}
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden />
            </a>
          )}
        </div>
        {publishedArticleUrl && (
          <ui.Button variant="outline" asChild>
            <a href={publishedArticleUrl} target="_blank" rel="noopener noreferrer">
              View on site <ExternalLink aria-hidden />
            </a>
          </ui.Button>
        )}
      </div>
      <div className="px-5 py-3 space-y-3 text-sm">
        {files.length > 0 && (
          <div>
            <button
              type="button"
              className="flex gap-2 items-center w-full"
              onClick={() => setShowFiles(!showFiles)}
              aria-expanded={showFiles}
            >
              <FileText className="w-4 h-4" aria-hidden />
              <span className="font-medium">{files.length} files</span>
              <span className="ml-auto text-muted-foreground">{showFiles ? 'Hide' : 'Show'}</span>
              <ChevronDown className="w-4 h-4" aria-hidden />
            </button>
            {showFiles && (
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {files.map(([key, value]) => (
                  <li key={key}>{getFileLabel(key, value)}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {showMystPackage && <MystPackageAccordion version={workVersion} />}
        {files.length === 0 && !showMystPackage && (
          <span className="flex gap-2 items-center text-muted-foreground">
            <EmptyIcon className="w-4 h-4" aria-hidden />
            {isMyst ? 'Web Article package' : 'No files in this version'}
          </span>
        )}
      </div>
    </ui.Card>
  );
}
