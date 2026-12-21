import { Link } from 'react-router';
import { ui, SiteLogo } from '@curvenote/scms-core';
import { Server } from 'lucide-react';
import type { SiteCardItem } from './types.js';

export default function SiteCard({ site }: { site: SiteCardItem }) {
  return (
    <ui.Card className="p-4 space-y-1 h-auto lg:p-6">
      <Link className="block" prefetch="none" to={`/app/sites/${site.name}`}>
        <SiteLogo
          className="object-cover mb-4 h-14"
          alt={site.title}
          logo={site.logo}
          logo_dark={site.logo_dark}
        />
      </Link>
      <Link
        prefetch="none"
        to={`/app/sites/${site.name}`}
        className="block mb-0 no-underline hover:underline"
      >
        <h2 className="my-2">{site.title}</h2>
      </Link>
      {site.external && (
        <div className="flex items-center gap-1 mt-[10px]">
          <Server className="inline-block w-3 h-3 align-middle" />
          <span className="font-mono text-xs text-foreground">Integration</span>
        </div>
      )}
    </ui.Card>
  );
}
