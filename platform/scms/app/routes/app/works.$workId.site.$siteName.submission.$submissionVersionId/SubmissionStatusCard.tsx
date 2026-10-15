import type { ReactNode } from 'react';
import { GitBranch } from 'lucide-react';
import { formatDate, SiteLogo, ui } from '@curvenote/scms-core';

type SiteVisualMetadata = { logo?: string; logo_dark?: string };

export function SubmissionStatusCard({
  versionMenu,
  submittedAt,
  site,
  domain,
  workVersionLabel,
  tracker,
  children,
  footer,
}: {
  versionMenu: ReactNode;
  submittedAt: string;
  site: { title: string; description: string | null; metadata: unknown };
  domain: string | null;
  workVersionLabel: string;
  tracker: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  const metadata = (site.metadata ?? {}) as SiteVisualMetadata;
  return (
    <ui.Card className="rounded-lg divide-y shadow-md">
      <div className="p-4 sm:p-6">
        <div className="flex gap-3 items-center mb-3 text-sm text-muted-foreground">
          {versionMenu}
          <span>Submitted {formatDate(submittedAt)}</span>
        </div>
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:gap-6 sm:justify-between sm:items-start">
          <div className="flex gap-4 items-center min-w-0">
            {(metadata.logo || metadata.logo_dark) && (
              <SiteLogo
                className="object-contain w-12 h-12 sm:w-16 sm:h-16 shrink-0"
                alt={site.title}
                logo={metadata.logo}
                logo_dark={metadata.logo_dark}
              />
            )}
            <div className="min-w-0">
              <div className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
                Submitting to
              </div>
              <h2 className="text-2xl font-semibold sm:text-3xl">{site.title}</h2>
              <p className="text-sm text-muted-foreground">
                {domain && (
                  <a
                    href={`https://${domain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    {domain}
                  </a>
                )}
                {domain && site.description && ' · '}
                {site.description}
              </p>
            </div>
          </div>
          <div className="flex gap-2 items-center self-start px-2.5 py-1 rounded-md border bg-muted/50 shrink-0">
            <GitBranch className="w-3.5 h-3.5" aria-hidden />
            <div>
              <div className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
                Work version
              </div>
              <div className="text-sm font-semibold leading-tight">{workVersionLabel}</div>
            </div>
          </div>
        </div>
        <div className="mt-8">{tracker}</div>
      </div>
      <div className="p-4 space-y-8 sm:p-6">{children}</div>
      <div className="p-4 text-sm sm:p-6 text-muted-foreground">{footer}</div>
    </ui.Card>
  );
}
