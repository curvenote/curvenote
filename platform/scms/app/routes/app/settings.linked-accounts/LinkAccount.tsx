import { AuthComponentMap, ui } from '@curvenote/scms-core';
import { useFetcher } from 'react-router';
import type { ClientSideSafeAuthOptions } from '@curvenote/scms-core';
import { useEffect, useState } from 'react';
import { LogIn } from 'lucide-react';
import { copyFor, logoHasName } from './providers';
import { Spinner } from '@curvenote/design/spinner';

/** One provider you could link: what it adds, and the button that starts its sign-in. */
export function LinkAccount({
  options,
  name,
}: {
  options: ClientSideSafeAuthOptions;
  name: string;
}) {
  const fetcher = useFetcher();
  const [laggySubmitting, setLaggySubmitting] = useState(false);

  useEffect(() => {
    if (fetcher.state === 'submitting') {
      setLaggySubmitting(true);
      const to = setTimeout(() => {
        setLaggySubmitting(false);
      }, 2000);
      return () => clearTimeout(to);
    }
  }, [fetcher.state]);

  // Unknown providers have no entry, whatever the map's type says.
  const Badge = (
    AuthComponentMap[options.provider] as (typeof AuthComponentMap)[string] | undefined
  )?.Badge;
  const { why } = copyFor(options.provider);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    // don't prevent default, this is additional to the form submission
    await fetch('/app/settings/linked-accounts', {
      method: 'POST',
      body: new FormData(e.currentTarget),
    });
  };

  return (
    <li className="flex flex-col gap-3 p-5 bg-card sm:[&:last-child:nth-child(odd)]:col-span-2">
      <div className="flex gap-3 items-center h-8">
        {Badge ? <Badge size={20} /> : null}
        {!(Badge && logoHasName(options.provider)) && <p className="text-sm font-medium">{name}</p>}
      </div>
      <p className="flex-1 text-sm text-muted-foreground">{why}</p>
      <fetcher.Form method="POST" action={`/auth/${options.provider}`} onSubmit={handleSubmit}>
        <input type="hidden" name="provider" value={options.provider} />
        <input type="hidden" name="intent" value="link" />
        <ui.Button
          size="sm"
          variant="outline"
          type="submit"
          disabled={fetcher.state !== 'idle' || laggySubmitting}
        >
          {(fetcher.state !== 'idle' || laggySubmitting) && <Spinner data-icon="inline-start" />}
          {fetcher.state !== 'idle' || laggySubmitting ? (
            `Linking ${name}`
          ) : (
            <>
              <LogIn /> Link {name}
            </>
          )}
        </ui.Button>
      </fetcher.Form>
    </li>
  );
}
