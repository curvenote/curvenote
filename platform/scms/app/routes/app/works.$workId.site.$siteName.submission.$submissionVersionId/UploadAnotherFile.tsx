import { WorkFileUpload } from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { OTHER_FILES_UPLOAD } from './otherFilesUpload';

type UploadAnotherFileProps = {
  details: WorkUploadDetails;
};

export function UploadAnotherFile({ details }: UploadAnotherFileProps) {
  return (
    <WorkFileUpload
      variant="button"
      cdnKey={details.cdnKey}
      config={OTHER_FILES_UPLOAD}
      loadedFileMetadata={details.metadata}
    />
  );
}
