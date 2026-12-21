import { ExternalLink } from 'lucide-react';
import { buildUrl, doi as doiUtils } from 'doi-utils';

export function DoiLink({ doi }: { doi: string }) {
  const label = doiUtils.normalize(doi) ?? doi;
  const href = buildUrl(doi);
  if (!href) {
    return null;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      className="flex w-fit max-w-full items-center gap-1 text-sm text-link hover:underline"
    >
      <span className="text-muted-foreground">DOI</span>
      <span className="truncate">{label}</span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
