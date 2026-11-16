import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { Lock } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import { journalKindsMapped } from '../../backend/doi/errors.js';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { JournalSetupDialog } from './JournalSetupDialog.js';
import { resetWhenIdle } from './journal.utils.js';

type SiteType = 'basic' | 'journal';

type DoiSiteTypeCardProps = {
  journal: SiteJournalDTO | null;
  locked: boolean;
  onCurvenotePrefix: boolean;
  prefix: string;
  siteTitle: string;
  journalKinds: string[];
};

const OPTIONS: { value: SiteType; label: string; description: string }[] = [
  {
    value: 'basic',
    label: 'General Site',
    description: 'Publish and share content from a lab, research group, or organization.',
  },
  {
    value: 'journal',
    label: 'Journal',
    description: 'Publish journal articles and preprints. Requires journal details.',
  },
];

function JournalSummary({
  journal,
  locked,
  onEdit,
}: {
  journal: SiteJournalDTO;
  locked: boolean;
  onEdit: () => void;
}) {
  const cells: [string, string | null][] = [
    ['Journal DOI', journal.doi],
    ['Electronic ISSN', journal.issnElectronic],
    ['Print ISSN', journal.issnPrint],
  ];
  return (
    <div className="p-4 space-y-3 border rounded-sm bg-stone-50 dark:bg-stone-800">
      <div>
        <div className="text-xs uppercase text-muted-foreground">Journal</div>
        <div className="font-medium">
          {journal.title}
          {journal.abbrevTitle && <span className="font-light"> ({journal.abbrevTitle})</span>}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-4 text-sm">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t">
        <p className="flex items-center gap-1.5 text-sm font-light">
          <Lock className="w-3 h-3" aria-hidden />
          {locked
            ? 'Title, DOI and ISSNs are locked because Crossref has received a Journal Article in this journal.'
            : 'Title, DOI and ISSNs lock once the first Journal Article is registered.'}
        </p>
        <ui.Button type="button" variant="outline" onClick={onEdit}>
          Edit Crossref journal
        </ui.Button>
      </div>
    </div>
  );
}

export function DoiSiteTypeCard({
  journal,
  locked,
  onCurvenotePrefix,
  prefix,
  siteTitle,
  journalKinds,
}: DoiSiteTypeCardProps) {
  const fetcher = useFetcher<DoiActionData>();
  const [setupOpen, setSetupOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) {
      return;
    }
    if (fetcher.data.info) {
      ui.toastSuccess(fetcher.data.info);
      setSetupOpen(false);
    } else if (fetcher.data.error && !fetcher.data.field) {
      ui.toastError(fetcher.data.error);
    }
  }, [fetcher.state, fetcher.data]);

  const openSetup = () => {
    resetWhenIdle(fetcher);
    setSetupOpen(true);
  };
  const value: SiteType = journal ? 'journal' : 'basic';
  const onValueChange = (next: string) => {
    if (next === 'journal' && !journal) {
      openSetup();
    } else if (next === 'basic' && journal) {
      setRemoveOpen(true);
    }
  };
  const kindsHoldJournal = journal !== null && journalKinds.length > 0;
  const disabled = (option: SiteType) =>
    fetcher.state !== 'idle' || (option === 'basic' && (locked || kindsHoldJournal));

  return (
    <ui.Card className="px-6 py-4 space-y-4">
      <div className="space-y-1">
        <h2>Site type</h2>
        <p className="text-sm font-light">
          Choose how this Site is used so we can show the relevant DOI registration settings.
        </p>
      </div>
      <div className="text-sm font-medium">How will you use this Site?</div>
      <ui.RadioGroup value={value} onValueChange={onValueChange} className="grid grid-cols-2 gap-3">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            htmlFor={`doi-site-type-${option.value}`}
            className={cn(
              'flex items-start gap-3 p-4 border rounded-sm',
              value === option.value && 'border-primary bg-primary/5',
              disabled(option.value) ? 'opacity-60' : 'cursor-pointer',
            )}
          >
            <ui.RadioGroupItem
              value={option.value}
              id={`doi-site-type-${option.value}`}
              disabled={disabled(option.value)}
              className="mt-1"
            />
            <span className="space-y-1">
              <span className="block text-sm font-medium">{option.label}</span>
              <span className="block text-sm font-light">{option.description}</span>
            </span>
          </label>
        ))}
      </ui.RadioGroup>
      <p className="text-sm font-light">
        The Site type can&apos;t be changed once Crossref has received a Journal Article in this
        journal.
      </p>
      {kindsHoldJournal && !locked && (
        <p className="text-sm font-light">{journalKindsMapped(journalKinds)}</p>
      )}
      {journal && <JournalSummary journal={journal} locked={locked} onEdit={openSetup} />}
      <JournalSetupDialog
        open={setupOpen}
        onOpenChange={setSetupOpen}
        journal={journal}
        locked={locked}
        prefix={prefix}
        siteTitle={siteTitle}
        onCurvenotePrefix={onCurvenotePrefix}
        fetcher={fetcher}
      />
      <ui.Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <ui.DialogContent>
          <ui.DialogHeader>
            <ui.DialogTitle>Remove the journal?</ui.DialogTitle>
            <ui.DialogDescription>
              The Site goes back to a General Site. You can set it up again later.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.DialogClose asChild>
              <ui.Button variant="ghost">Cancel</ui.Button>
            </ui.DialogClose>
            <ui.Button
              variant="destructive"
              onClick={() => {
                setRemoveOpen(false);
                if (journal) {
                  fetcher.submit({ intent: 'remove-journal' }, { method: 'POST' });
                }
              }}
            >
              Remove journal
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </ui.Card>
  );
}
