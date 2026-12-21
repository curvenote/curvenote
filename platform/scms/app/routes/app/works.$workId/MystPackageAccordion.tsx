import { useFetcher } from 'react-router';
import { Package } from 'lucide-react';
import type { MystPackageResponse } from './mystPackageOutline';
import { MystPackagePages } from './MystPackagePages';
import { shouldLoadMystPackage } from './shouldLoadMystPackage';
import type { WorkVersionForDetailsClient } from './types';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@curvenote/design/accordion';

type MystPackageAccordionProps = {
  version: Pick<WorkVersionForDetailsClient, 'id' | 'work_id'>;
};

export function MystPackageAccordion({ version }: MystPackageAccordionProps) {
  const fetcher = useFetcher<MystPackageResponse>();
  function onValueChange(value: string) {
    if (shouldLoadMystPackage(value, fetcher.state, fetcher.data)) {
      fetcher.load(`/app/works/${version.work_id}/versions/${version.id}/myst-package`);
    }
  }
  return (
    <Accordion type="single" collapsible onValueChange={onValueChange}>
      <AccordionItem value="myst-package" className="border-b-0">
        <AccordionTrigger className="py-0 hover:no-underline">
          <span className="flex gap-2 items-center mr-auto">
            <Package className="w-4 h-4" aria-hidden />
            <span className="font-medium">Web Article package</span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="pt-2 pb-0">
          <MystPackagePages result={fetcher.state === 'idle' ? fetcher.data : undefined} />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
