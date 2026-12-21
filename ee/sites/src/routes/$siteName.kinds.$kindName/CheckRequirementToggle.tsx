import { ui, cn } from '@curvenote/scms-core';
import { OctagonAlert, CircleAlert } from 'lucide-react';
import { useFetcher } from 'react-router';
import { useState } from 'react';
import type { Check } from '@curvenote/check-definitions';

export function CheckRequirementToggle({ check }: { check: Check }) {
  const fetcher = useFetcher();
  const [value, setValue] = useState<string>(check.optional ? 'warn' : 'require');
  return (
    <div className="flex flex-col w-full gap-2 px-6 py-6">
      <h3 className="mb-2 text-lg font-semibold">What happens if a paper fails this check?</h3>
      <ui.ToggleGroup
        type="single"
        className="flex justify-start gap-3"
        value={value}
        aria-label="Check requirement level"
        onValueChange={(newValue) => {
          if (!newValue) return;
          setValue(newValue);
          const formData = new FormData();
          formData.append('intent', 'update-kind-check-optional');
          formData.append('checkId', check.id);
          formData.append('optional', newValue);
          fetcher.submit(formData, { method: 'post' });
        }}
      >
        <ui.ToggleGroupItem
          value="require"
          aria-label="Require - Block submission"
          className={cn(
            'inline-flex items-center gap-2 px-5 py-3 rounded-lg font-medium text-sm border',
            'justify-center transition-colors duration-150 cursor-pointer',
            'bg-card border-transparent font-light text-inherit shadow-sm',
            'data-[state=on]:bg-destructive-tint data-[state=on]:hover:bg-destructive-tint! data-[state=on]:border-destructive-line data-[state=on]:text-destructive',
            'focus-visible:ring-2 focus-visible:ring-destructive',
          )}
        >
          <OctagonAlert className="w-5 h-5 stroke-[1.5px] stroke-destructive" aria-hidden="true" />
          Require - Block submission
        </ui.ToggleGroupItem>
        <ui.ToggleGroupItem
          value="warn"
          aria-label="Warn - Just suggest they fix it"
          className={cn(
            'inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm border',
            'justify-center transition-colors duration-150 cursor-pointer',
            'bg-card border-transparent font-light text-inherit shadow-sm',
            'data-[state=on]:bg-yellow-tint data-[state=on]:hover:bg-yellow-tint! data-[state=on]:border-yellow-line data-[state=on]:text-yellow',
            'focus-visible:ring-2 focus-visible:ring-yellow',
          )}
        >
          <CircleAlert className="w-8 h-8 stroke-[1.5px] stroke-yellow" aria-hidden="true" />
          Warn - Just suggest they fix it
        </ui.ToggleGroupItem>
      </ui.ToggleGroup>
    </div>
  );
}
