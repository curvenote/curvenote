import { cn, ui } from '@curvenote/scms-core';
import type { JournalMatchDTO } from '../../backend/doi/types.js';
import { issnSummary } from './journal.utils.js';

type JournalMatchOptionProps = {
  match: JournalMatchDTO;
  picked: boolean;
};

export function JournalMatchOption({ match, picked }: JournalMatchOptionProps) {
  const id = `doi-journal-match-${match.doi}`;
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start gap-3 p-3 border rounded-sm',
        picked && 'border-primary bg-primary/5',
        match.takenByOtherSite ? 'opacity-60' : 'cursor-pointer',
      )}
    >
      <ui.RadioGroupItem
        value={match.doi}
        id={id}
        disabled={match.takenByOtherSite}
        className="mt-1"
      />
      <span className="space-y-1">
        <span className="block text-sm font-medium">{match.title}</span>
        <span className="block text-sm font-light">
          Journal DOI <span className="font-mono">{match.doi}</span> · {issnSummary(match)}
        </span>
        {match.takenByOtherSite && (
          <span className="block text-sm text-muted-foreground">Used by another Site</span>
        )}
      </span>
    </label>
  );
}
