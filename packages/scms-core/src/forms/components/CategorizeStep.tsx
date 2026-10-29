import { useState } from 'react';
import * as ui from '../../components/ui/index.js';
import {
  categorizeLabel,
  categorizeOptions,
  type CategorizeChoice,
  type CategorizeCollection,
  type CategorizeKind,
} from '../categorize.js';

type CategorizeStepProps = {
  collections: CategorizeCollection[];
  siteKinds: CategorizeKind[];
  choice: CategorizeChoice;
  readOnly?: boolean;
};

type ReadOnlyCategorizeProps = Pick<CategorizeStepProps, 'collections' | 'siteKinds' | 'choice'>;

function ReadOnlyCategorize({ collections, siteKinds, choice }: ReadOnlyCategorizeProps) {
  const collection = collections.find((item) => item.id === choice.collectionId);
  const kind = siteKinds.find((item) => item.id === choice.kindId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Collection</p>
        <p className="text-sm">{collection && categorizeLabel(collection)}</p>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Submission kind</p>
        <p className="text-sm">{kind && categorizeLabel(kind)}</p>
      </div>
    </div>
  );
}

export function CategorizeStep({ collections, siteKinds, choice, readOnly }: CategorizeStepProps) {
  const [current, setCurrent] = useState<CategorizeChoice>(choice);
  const options = categorizeOptions(collections, siteKinds, current);

  if (readOnly) {
    return <ReadOnlyCategorize collections={collections} siteKinds={siteKinds} choice={choice} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Collection</legend>
        <ui.RadioGroup
          name="collectionId"
          value={options.collectionId ?? ''}
          onValueChange={(collectionId) => setCurrent({ collectionId, kindId: current.kindId })}
        >
          {options.collections.map((collection) => (
            <div key={collection.id} className="flex items-center gap-2">
              <ui.RadioGroupItem value={collection.id} id={`collection-${collection.id}`} />
              <ui.Label htmlFor={`collection-${collection.id}`}>
                {categorizeLabel(collection)}
              </ui.Label>
            </div>
          ))}
        </ui.RadioGroup>
      </fieldset>
      {options.collectionId && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium">Submission kind</legend>
          {options.kindFixed ? (
            <>
              <p className="text-sm">{categorizeLabel(options.kinds[0])}</p>
              <input type="hidden" name="kindId" value={options.kindId} />
            </>
          ) : (
            <ui.RadioGroup
              name="kindId"
              value={options.kindId ?? ''}
              onValueChange={(kindId) => setCurrent({ ...current, kindId })}
            >
              {options.kinds.map((kind) => (
                <div key={kind.id} className="flex items-center gap-2">
                  <ui.RadioGroupItem value={kind.id} id={`kind-${kind.id}`} />
                  <ui.Label htmlFor={`kind-${kind.id}`}>{categorizeLabel(kind)}</ui.Label>
                </div>
              ))}
            </ui.RadioGroup>
          )}
        </fieldset>
      )}
    </div>
  );
}
