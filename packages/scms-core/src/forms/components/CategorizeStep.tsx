import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../utils/index.js';
import {
  categorizeLabel,
  categorizeOptions,
  type CategorizeChoice,
  type CategorizeCollection,
  type CategorizeKind,
} from '../categorize.js';
import { Label } from '@curvenote/design/label';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';

type CategorizeStepProps = {
  collections: CategorizeCollection[];
  siteKinds: CategorizeKind[];
  choice: CategorizeChoice;
  readOnly?: boolean;
};

const KIND_FIXED = 'border-foreground bg-foreground text-background';

const KIND_CHECKED =
  'has-[[data-state=checked]]:border-foreground has-[[data-state=checked]]:bg-foreground has-[[data-state=checked]]:text-background';

const CHOICE_CHECKED =
  'has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5';

type ChoiceProps = {
  id: string;
  value: string;
  label: string;
};

function CollectionCard({ id, value, label }: ChoiceProps) {
  return (
    <Label
      htmlFor={id}
      className={cn('flex gap-3 items-center p-4 rounded-lg border cursor-pointer', CHOICE_CHECKED)}
    >
      <RadioGroupItem value={value} id={id} />
      <span className="text-base font-medium">{label}</span>
    </Label>
  );
}

function KindPill({ id, value, label }: ChoiceProps) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        'flex gap-2 items-center px-4 py-2 font-normal rounded-full border cursor-pointer',
        KIND_CHECKED,
      )}
    >
      <RadioGroupItem value={value} id={id} />
      {label}
    </Label>
  );
}

type ReadOnlyCategorizeProps = Pick<CategorizeStepProps, 'collections' | 'siteKinds' | 'choice'>;

function ReadOnlyCategorize({ collections, siteKinds, choice }: ReadOnlyCategorizeProps) {
  const collection = collections.find((item) => item.id === choice.collectionId);
  const kind = siteKinds.find((item) => item.id === choice.kindId);

  return (
    <p className="flex flex-wrap gap-2 items-center text-sm">
      {collection && (
        <span className="px-3 py-1 font-medium rounded-full bg-primary/10 text-primary">
          <span className="sr-only">Collection: </span>
          {categorizeLabel(collection)}
        </span>
      )}
      {collection && kind && <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden />}
      {kind && (
        <span className="px-3 py-1 font-medium rounded-full bg-foreground text-background">
          <span className="sr-only">Submission kind: </span>
          {categorizeLabel(kind)}
        </span>
      )}
    </p>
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
      <p className="text-sm text-muted-foreground">
        Pick the collection your work goes into, then the kind of work it is.
      </p>
      <fieldset className="flex flex-col">
        <legend className="mb-3 text-sm font-medium">Collection</legend>
        <RadioGroup
          name="collectionId"
          value={options.collectionId ?? ''}
          onValueChange={(collectionId) => setCurrent({ collectionId, kindId: current.kindId })}
          className="sm:grid-cols-3"
        >
          {options.collections.map((collection) => (
            <CollectionCard
              key={collection.id}
              id={`collection-${collection.id}`}
              value={collection.id}
              label={categorizeLabel(collection)}
            />
          ))}
        </RadioGroup>
      </fieldset>
      {options.collectionId && (
        <fieldset className="flex flex-col">
          <legend className="mb-3 text-sm font-medium">Submission kind</legend>
          {options.kindFixed ? (
            <>
              <p className={cn('self-start px-4 py-2 text-sm rounded-full border', KIND_FIXED)}>
                {categorizeLabel(options.kinds[0])}
              </p>
              <input type="hidden" name="kindId" value={options.kindId} />
            </>
          ) : (
            <RadioGroup
              name="kindId"
              value={options.kindId ?? ''}
              onValueChange={(kindId) => setCurrent({ ...current, kindId })}
              className="flex flex-wrap gap-2"
            >
              {options.kinds.map((kind) => (
                <KindPill
                  key={kind.id}
                  id={`kind-${kind.id}`}
                  value={kind.id}
                  label={categorizeLabel(kind)}
                />
              ))}
            </RadioGroup>
          )}
        </fieldset>
      )}
    </div>
  );
}
