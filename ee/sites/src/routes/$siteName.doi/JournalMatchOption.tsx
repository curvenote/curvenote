import { cn } from '@curvenote/scms-core';
import type { JournalMatchDTO } from '../../backend/doi/types.js';
import { issnSummary, journalKey } from './journal.utils.js';
import { RadioGroupItem } from '@curvenote/design/radio-group';

type JournalMatchOptionProps = {
  match: JournalMatchDTO;
  picked: boolean;
};

/** Why a match can't be picked, or null when it can. */
export function unavailableReason(match: JournalMatchDTO): string | null {
  if (match.takenByOtherSite) {
    return 'Used by another Site';
  }
  if (match.outsidePrefix) {
    return 'Registered under another prefix';
  }
  return null;
}

export function JournalMatchOption({ match, picked }: JournalMatchOptionProps) {
  const key = journalKey(match);
  const id = `doi-journal-match-${key}`;
  const unavailable = unavailableReason(match);
  const issns = issnSummary(match);
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start gap-3 p-3 border rounded-sm',
        picked && 'border-primary bg-primary/5',
        unavailable ? 'opacity-60' : 'cursor-pointer',
      )}
    >
      <RadioGroupItem value={key} id={id} disabled={!!unavailable} className="mt-1" />
      <span className="space-y-1">
        <span className="block text-sm font-medium">{match.title}</span>
        <span className="block text-sm font-light">
          {match.doi && (
            <>
              Journal DOI <span className="font-mono">{match.doi}</span>
            </>
          )}
          {match.doi && issns && ' · '}
          {issns}
        </span>
        {unavailable && <span className="block text-sm text-muted-foreground">{unavailable}</span>}
      </span>
    </label>
  );
}
