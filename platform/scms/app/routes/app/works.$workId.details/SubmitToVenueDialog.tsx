import { useEffect, useRef, useState } from 'react';
import { useFetcher, useNavigate } from 'react-router';
import { Loader2, Send } from 'lucide-react';
import { ui, SiteMark } from '@curvenote/scms-core';
import type { SubmitToVenue } from '../works.$workId/types';
import { resolveSubmitRedirectTarget } from './submitToSiteRedirect';
import { SubmitToSiteEarlyAccessMessage } from './SubmitToSiteEarlyAccessMessage';

type SubmitToSiteFetcherData = {
  success?: boolean;
  intent?: string;
  siteName?: string;
  submissionVersionId?: string;
  redirectPath?: string;
  alreadySubmitted?: boolean;
  error?: string | { message?: string };
};

function getErrorMessage(data: SubmitToSiteFetcherData | undefined): string | null {
  if (!data?.error) {
    return null;
  }
  if (typeof data.error === 'string') {
    return data.error;
  }
  return data.error.message ?? 'Could not submit to site';
}

type SubmitToVenueDialogProps = {
  basePath: string;
  canSubmitToSite: boolean;
  submitToVenue: SubmitToVenue;
};

export function SubmitToVenueDialog({
  basePath,
  canSubmitToSite,
  submitToVenue,
}: SubmitToVenueDialogProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const fetcher = useFetcher<SubmitToSiteFetcherData>();
  // Synchronous guard closing the double-click window before `disabled` re-renders.
  const submitLockRef = useRef(false);
  const { version, sites } = submitToVenue;
  const submittingSiteName = fetcher.formData?.get('siteName');
  const showsVersion = canSubmitToSite && version != null;
  const isSubmitting = fetcher.state !== 'idle';

  useEffect(() => {
    if (fetcher.state !== 'idle') {
      return;
    }
    // Settled: release the click guard even when there is no response body (e.g. network
    // error on first attempt) so a failed submit can be retried.
    submitLockRef.current = false;
    if (!fetcher.data) {
      return;
    }
    // The fetcher only posts submit-to-site, so an error response belongs to this
    // submit even when it carries no intent (e.g. invalid form data).
    const errorMessage = getErrorMessage(fetcher.data);
    if (errorMessage) {
      ui.toastError(errorMessage);
      return;
    }
    if (fetcher.data.intent !== 'submit-to-site') {
      return;
    }
    if (fetcher.data.success) {
      const target = resolveSubmitRedirectTarget(fetcher.data, basePath);
      if (target) {
        navigate(target);
      } else {
        // The submission succeeded server-side; some extensions return no destination.
        ui.toastSuccess('Submitted successfully');
        setOpen(false);
      }
    }
  }, [basePath, fetcher.data, fetcher.state, navigate]);

  function submitTo(siteName: string) {
    if (!version || submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    fetcher.submit(
      { intent: 'submit-to-site', siteName, workVersionId: version.id },
      { method: 'post', action: basePath },
    );
  }

  return (
    <ui.Dialog open={open} onOpenChange={setOpen}>
      <ui.DialogTrigger asChild>
        <ui.Button
          variant="ghost"
          className="rounded-none px-3 py-2.5 h-auto shrink-0 bg-background hover:bg-accent/50"
          aria-label="Submit to a venue"
        >
          <Send className="w-4 h-4 stroke-[1.5px] text-primary" />
        </ui.Button>
      </ui.DialogTrigger>
      <ui.DialogContent {...(showsVersion ? {} : { 'aria-describedby': undefined })}>
        <ui.DialogHeader>
          <ui.DialogTitle>Submit to a venue</ui.DialogTitle>
          {showsVersion ? (
            <ui.DialogDescription>
              Your latest version, v{version.number}, will be sent.
            </ui.DialogDescription>
          ) : null}
        </ui.DialogHeader>
        {!canSubmitToSite ? (
          <SubmitToSiteEarlyAccessMessage />
        ) : !version ? (
          <p className="text-sm text-muted-foreground">
            Finish a version of this work before submitting it to a venue.
          </p>
        ) : sites.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No venues are open for submissions right now.
          </p>
        ) : (
          <ui.Command className="gap-2 bg-transparent">
            <div className="rounded-md border border-input">
              <ui.CommandInput placeholder="Search venues..." autoFocus />
            </div>
            <ui.CommandList className="-mx-2 max-h-[min(400px,60vh)]">
              <ui.CommandEmpty>No venues match your search.</ui.CommandEmpty>
              {sites.map((site) => (
                <ui.CommandItem
                  key={site.name}
                  value={site.name}
                  keywords={[site.title, site.description ?? '']}
                  disabled={site.alreadySubmitted || isSubmitting}
                  onSelect={() => submitTo(site.name)}
                  className="gap-3 items-start px-2 py-2"
                >
                  <SiteMark
                    title={site.title}
                    logo={site.logo}
                    logo_dark={site.logo_dark}
                    className="w-8 h-8"
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium truncate">{site.title}</span>
                    <span className="block text-xs leading-snug text-muted-foreground">
                      {site.description ?? site.name}
                    </span>
                  </span>
                  {site.alreadySubmitted ? (
                    <ui.Badge variant="secondary">
                      <Send data-icon="inline-start" aria-hidden />
                      Submitted
                    </ui.Badge>
                  ) : null}
                  {submittingSiteName === site.name ? (
                    <Loader2 className="animate-spin" aria-label="Submitting" />
                  ) : null}
                </ui.CommandItem>
              ))}
            </ui.CommandList>
          </ui.Command>
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}
