import type { SearchStatus } from './journal.utils.js';

type JournalSearchStatusProps = { status: SearchStatus; query: string; prefix: string };

export function JournalSearchStatus({ status, query, prefix }: JournalSearchStatusProps) {
  switch (status.kind) {
    case 'loading':
      return <p className="text-sm text-muted-foreground">Searching Crossref</p>;
    case 'results':
      if (status.matches.length === 0) {
        return (
          <p className="text-sm text-muted-foreground">{`No journals under ${prefix} match “${query}”.`}</p>
        );
      }
      if (status.matches.length === 1) {
        return <p className="text-sm text-muted-foreground">1 journal found</p>;
      }
      return (
        <p className="text-sm text-muted-foreground">{`${status.matches.length} journals found`}</p>
      );
    case 'invalid':
      return <p className="text-sm text-destructive">{status.message}</p>;
    case 'unavailable':
      return <p className="text-sm text-amber-700 dark:text-amber-400">{status.message}</p>;
    default:
      return null;
  }
}
