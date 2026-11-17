import { useState } from 'react';
import { Link } from 'react-router';
import { Check, Copy } from 'lucide-react';
import { AuthComponentMap, ui } from '@curvenote/scms-core';
import { Section, SectionHead } from './parts';

/** The account's own facts, read-only: its ID, and the sign-in it was made with. */
export function AccountFacts({
  id,
  primaryProvider,
  canSeeLinkedAccounts,
}: {
  id: string;
  primaryProvider: string | null;
  canSeeLinkedAccounts: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const Badge = primaryProvider ? AuthComponentMap[primaryProvider]?.Badge : null;
  return (
    <Section>
      <SectionHead title="Account">For support, and to tell your accounts apart.</SectionHead>
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-sm font-medium">Account ID</p>
          <div className="flex items-center max-w-sm h-9 rounded-md border border-input bg-stone-50 dark:bg-input/30">
            <code className="flex-1 px-3 font-mono text-xs truncate">{id}</code>
            <button
              type="button"
              aria-label="Copy account ID"
              className="flex items-center px-2.5 h-full cursor-pointer text-muted-foreground hover:text-foreground"
              onClick={() => {
                navigator.clipboard?.writeText(id).catch(() => {});
                setCopied(true);
                ui.toastSuccess('Account ID copied');
                setTimeout(() => setCopied(false), 1200);
              }}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            </button>
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Primary sign-in</p>
          <div className="flex gap-2.5 items-center h-9 text-sm">
            {primaryProvider == null ? (
              <span className="text-muted-foreground">None set</span>
            ) : Badge ? (
              <Badge showName />
            ) : (
              <span className="first-letter:uppercase">{primaryProvider}</span>
            )}
            {canSeeLinkedAccounts && (
              <Link
                to="/app/settings/linked-accounts"
                className="ml-2 text-primary hover:underline"
              >
                Linked Accounts
              </Link>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}
