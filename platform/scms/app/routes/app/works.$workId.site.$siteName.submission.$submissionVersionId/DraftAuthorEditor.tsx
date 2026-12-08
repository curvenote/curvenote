import { useState, type KeyboardEvent } from 'react';
import {
  AUTHOR_METADATA_FIELD,
  AuthorField,
  useChecksRowEdit,
  type AuthorFieldMetadata,
} from '@curvenote/scms-core';
import { useSavedKey } from './useSavedKey';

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
  const onEdit = useChecksRowEdit();
  function change(next: Partial<AuthorFieldMetadata>) {
    setValue((current) => ({ ...current, ...next }));
    onEdit();
  }
  return (
    <div onKeyDown={keepEnterInEditor}>
      {value !== initial && (
        <input type="hidden" name={AUTHOR_METADATA_FIELD} value={JSON.stringify(value)} />
      )}
      <AuthorField
        schema={{ name: 'authors', title: 'Authors', required: false }}
        value={value.authors}
        onChange={(authors) => change({ authors })}
        affiliationList={value.affiliations}
        onAffiliationListChange={(affiliations) => change({ affiliations })}
        autoSave={false}
      />
    </div>
  );
}

export function DraftAuthorEditor({ initial }: DraftAuthorEditorProps) {
  const key = useSavedKey();
  return <LoadedAuthorEditor key={key} initial={initial} />;
}
