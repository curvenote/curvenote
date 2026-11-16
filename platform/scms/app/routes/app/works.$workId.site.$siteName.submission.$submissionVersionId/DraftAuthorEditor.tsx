import { useState, type KeyboardEvent } from 'react';
import { useLocation } from 'react-router';
import {
  AUTHOR_METADATA_FIELD,
  AuthorMetadataForm,
  type AuthorFieldMetadata,
} from '@curvenote/scms-core';

type DraftAuthorEditorProps = {
  initial: AuthorFieldMetadata;
};

export function keepEnterInEditor(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}

function LoadedAuthorEditor({ initial }: DraftAuthorEditorProps) {
  const [value, setValue] = useState(initial);
  return (
    <div onKeyDown={keepEnterInEditor}>
      {value !== initial && (
        <input type="hidden" name={AUTHOR_METADATA_FIELD} value={JSON.stringify(value)} />
      )}
      <AuthorMetadataForm value={value} onChange={setValue} />
    </div>
  );
}

export function DraftAuthorEditor({ initial }: DraftAuthorEditorProps) {
  const location = useLocation();
  return <LoadedAuthorEditor key={location.key} initial={initial} />;
}
