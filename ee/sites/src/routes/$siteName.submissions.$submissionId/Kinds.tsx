import type { SubmissionEditorCollection, SubmissionEditorKind } from './types.js';
import { DetailFieldEditorShell, DetailFieldEditorTrigger } from './DetailFieldEditor.js';
import { AttributeChangeDialog } from './AttributeChangeDialog.js';
import type { AttributeChangeOption } from './AttributeChangeDialog.utils.js';
import {
  buildKindChangeOptions,
  getCollectionTitle,
  getOptimisticNameOrTitle,
  isKindInCollection,
  resolveKindChangeOutcome,
} from './AttributeChangeDialog.utils.js';
import { useAttributeChangeDialog } from './useAttributeChangeDialog.js';

type KindsProps = {
  collection?: SubmissionEditorCollection;
  siteKinds: SubmissionEditorKind[];
  canAllowKinds: boolean;
  kindId: string;
  kindNameOrTitle: string;
  canUpdate: boolean;
  withoutDois: boolean;
};

export function Kinds({
  collection,
  siteKinds,
  canAllowKinds,
  kindId,
  kindNameOrTitle,
  canUpdate,
  withoutDois,
}: KindsProps) {
  const { open, handleOpenChange, beginSubmit, fetcher } = useAttributeChangeDialog<{
    error?: string;
    kindId: string;
    kindName: string;
  }>({ resolveOutcome: resolveKindChangeOutcome });

  const kinds = collection?.kinds ?? [];
  const submissionKindMatch = kinds.some((kind) => kind.id === kindId);
  const current = kinds.find((k) => k.id === kindId);
  const options = collection
    ? buildKindChangeOptions({ siteKinds, collection, canAllowKinds })
    : [];
  const canChangeKind = canUpdate && collection != null;

  const handleConfirm = (option: AttributeChangeOption) => {
    if (!collection) {
      return;
    }
    beginSubmit();
    fetcher.submit(
      {
        collection_id: collection.id,
        kind_id: option.id,
        name_or_title: option.label,
        ...(isKindInCollection(collection, option.id) ? {} : { allow_in_collection: 'true' }),
        formAction: 'set-kind',
      },
      { method: 'POST' },
    );
  };

  const kindTitle = getOptimisticNameOrTitle(
    fetcher.formData,
    current?.content?.title,
    current?.name,
    kindNameOrTitle,
  );

  return (
    <div className="w-full min-w-0">
      <DetailFieldEditorShell
        value={
          <>
            {kindTitle ?? current?.name}
            {withoutDois && fetcher.state === 'idle' && (
              <span className="text-muted-foreground">{" · This kind doesn't get DOIs yet"}</span>
            )}
          </>
        }
        valueClassName={!submissionKindMatch ? 'font-semibold text-destructive' : undefined}
      >
        {canChangeKind && (
          <DetailFieldEditorTrigger title="Change kind" onClick={() => handleOpenChange(true)} />
        )}
      </DetailFieldEditorShell>
      {canChangeKind && collection && (
        <AttributeChangeDialog
          open={open}
          onOpenChange={handleOpenChange}
          title="Change submission kind"
          calloutType="info"
          calloutMessage={
            <>
              This article is in the <strong>{getCollectionTitle(collection)}</strong> collection.
            </>
          }
          options={options}
          currentId={kindId}
          confirmLabel="Change kind"
          isSubmitting={fetcher.state !== 'idle'}
          error={fetcher.data?.error}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  );
}
