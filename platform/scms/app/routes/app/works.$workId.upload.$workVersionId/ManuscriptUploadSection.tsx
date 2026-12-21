import { useCallback } from 'react';
import { useFetcher } from 'react-router';
import { Upload } from 'lucide-react';
import type { FileUploadConfig } from '@curvenote/scms-core';
import { SectionWithHeading, WorkFileUpload } from '@curvenote/scms-core';
import type { WorkUploadDetails } from './loadWorkUploadDetails.server';

function titleFromUploadedFileName(filename: string): string {
  const base = filename.replace(/^.*[/\\]/, '');
  const dot = base.lastIndexOf('.');
  if (dot <= 0) {
    return base.trim();
  }
  return base.slice(0, dot).trim();
}

type ManuscriptUploadSectionProps = {
  details: WorkUploadDetails;
  uploadConfig: Record<string, FileUploadConfig>;
};

export function ManuscriptUploadSection({ details, uploadConfig }: ManuscriptUploadSectionProps) {
  const { cdnKey, metadata, title, extractedMetadata, hasMetadataExtractScope } = details;
  const autoTitleFromFilenameFetcher = useFetcher();

  const suggestArticleTitleFromSelectedFiles = useCallback(
    (files: File[]) => {
      if (hasMetadataExtractScope) {
        return;
      }

      const first = files[0];
      if (!first?.name) {
        return;
      }

      const hasStoredTitle = Boolean(title?.trim());
      const hasExtractedTitle = Boolean(extractedMetadata?.title?.trim());
      if (hasStoredTitle || hasExtractedTitle) {
        return;
      }

      const suggested = titleFromUploadedFileName(first.name);
      if (!suggested) {
        return;
      }

      autoTitleFromFilenameFetcher.submit(
        { intent: 'update-title', title: suggested },
        { method: 'post' },
      );
    },
    [title, extractedMetadata, hasMetadataExtractScope, autoTitleFromFilenameFetcher.submit],
  );

  return (
    <SectionWithHeading
      heading="Upload your manuscript"
      icon={<Upload className="w-5 h-5" />}
      className="space-y-4 max-w-3xl"
    >
      <p className="text-base text-muted-foreground">
        Preferably MS Word (.docx) of up to 100 MB (although PDF files will also be accepted). See
        messages on individual check services below for any stricter limits they may impose.
      </p>
      <WorkFileUpload
        cdnKey={cdnKey}
        config={uploadConfig['manuscript']}
        loadedFileMetadata={metadata as any}
        onFilesSelected={suggestArticleTitleFromSelectedFiles}
      />
    </SectionWithHeading>
  );
}
