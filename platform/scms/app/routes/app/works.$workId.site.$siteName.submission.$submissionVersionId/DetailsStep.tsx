import { useState } from 'react';
import { AUTHOR_METADATA_FIELD } from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import {
  WorkDetailsSections,
  type WorkDetailsValues,
} from '../works.$workId.upload.$workVersionId/WorkDetailsSections';
import { keepEnterInEditor } from './DraftAuthorEditor';

type DetailsStepProps = {
  details: WorkUploadDetails;
};

export function DetailsStep({ details }: DetailsStepProps) {
  const [values, setValues] = useState<WorkDetailsValues>({
    authorMetadata: details.authorFieldMetadata,
    thumbnail: null,
  });
  return (
    <div onKeyDown={keepEnterInEditor}>
      <input
        type="hidden"
        name={AUTHOR_METADATA_FIELD}
        value={JSON.stringify(values.authorMetadata)}
      />
      <input type="hidden" name="thumbnail" value={values.thumbnail ?? ''} />
      <WorkDetailsSections details={details} onChange={setValues} />
    </div>
  );
}
