import { httpError, resolvePeerSender, type PeerSitesExtension } from '@curvenote/scms-core';

type SubmitSite = { $config: AppConfig; site: { name: string } };

export function assertAcceptsApiSubmissions(ctx: SubmitSite, extensions: PeerSitesExtension[]) {
  if (resolvePeerSender(ctx.$config, extensions, ctx.site.name)) {
    throw httpError(409, `${ctx.site.name} takes submissions from its submission form only`);
  }
}
