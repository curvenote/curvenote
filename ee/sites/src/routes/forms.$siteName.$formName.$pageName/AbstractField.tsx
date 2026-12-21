import { AlertCircle } from 'lucide-react';
import type { ParagraphOption } from './types.js';
import { cn, ui } from '@curvenote/scms-core';
import { Textarea } from '@curvenote/design/textarea';
import { useSaveField } from './useSaveField.js';

type AbstractFieldProps = {
  schema: ParagraphOption;
  value: string;
  onChange: (value: string) => void;
  draftObjectId?: string | null;
  onDraftCreated?: (id: string) => void;
};

export function AbstractField({
  schema,
  value,
  onChange,
  draftObjectId = null,
  onDraftCreated,
}: AbstractFieldProps) {
  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
  const maxWords = schema.maxWordCount ?? 0;
  const progressPercentage = maxWords > 0 ? (wordCount / maxWords) * 100 : 0;
  const isOverLimit = maxWords > 0 && wordCount > maxWords;
  const isValid = value.trim().length > 0 && !isOverLimit;
  const save = useSaveField(draftObjectId ?? null, schema.name, onDraftCreated);

  return (
    <div className="space-y-2">
      <ui.FormLabel
        htmlFor={schema.name}
        required={schema.required}
        valid={isValid}
        defined={value.trim().length > 0}
      >
        {schema.title}
      </ui.FormLabel>
      <Textarea
        id={schema.name}
        rows={8}
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v);
          save(v);
        }}
        className="w-full min-h-[200px] resize-y field-sizing-fixed"
      />
      {maxWords > 0 && (
        <div className="flex gap-3 items-center">
          <div className="overflow-hidden flex-1 h-2 rounded-full bg-muted">
            <div
              className={cn('h-full transition-all', isOverLimit ? 'bg-destructive' : 'bg-success')}
              style={{ width: `${Math.min(progressPercentage, 100)}%` }}
            />
          </div>
          <span
            className={cn(
              'flex items-center gap-1 text-sm whitespace-nowrap',
              isOverLimit ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {isOverLimit && <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            {wordCount}/{maxWords} words
          </span>
        </div>
      )}
    </div>
  );
}
