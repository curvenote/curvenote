import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import type { DoiBlockers } from './RegisterDoi.utils.js';

type BlockerProps = {
  children: ReactNode;
};

export function Blocker({ children }: BlockerProps) {
  return (
    <div className="flex gap-2 items-center">
      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden />
      <p className="text-sm">{children}</p>
    </div>
  );
}

type SupportBlockerProps = {
  sentence: string;
};

function SupportBlocker({ sentence }: SupportBlockerProps) {
  return (
    <Blocker>
      {sentence}{' '}
      <CurvenoteSupportLink
        title="Add a domain to this Site"
        prompt="Which domain should this Site use?"
        className="text-primary hover:underline"
      >
        Contact Curvenote support
      </CurvenoteSupportLink>
    </Blocker>
  );
}

type BlockersProps = {
  blockers: DoiBlockers;
  /** DOI Registration page; only for people who can configure it. */
  setupUrl?: string;
};

export function Blockers({ blockers, setupUrl }: BlockersProps) {
  switch (blockers.kind) {
    case 'site_setup':
      return (
        <div className="flex gap-4 justify-between items-center w-full min-w-0">
          <p className="text-sm">{blockers.sentence}</p>
          {setupUrl && (
            <ui.Button asChild>
              <Link to={setupUrl}>{blockers.action}</Link>
            </ui.Button>
          )}
        </div>
      );
    case 'support':
      return <SupportBlocker sentence={blockers.sentence} />;
    case 'admin':
      return <Blocker>{blockers.sentence}</Blocker>;
    case 'setup':
      return (
        <Blocker>
          {blockers.sentence}
          {setupUrl && (
            <>
              {' '}
              <Link to={setupUrl} className="text-primary hover:underline">
                {blockers.action}
              </Link>
            </>
          )}
        </Blocker>
      );
    case 'submission':
      return (
        <div className="space-y-2">
          {blockers.sentences.map((sentence) => (
            <Blocker key={sentence}>{sentence}</Blocker>
          ))}
        </div>
      );
  }
}
