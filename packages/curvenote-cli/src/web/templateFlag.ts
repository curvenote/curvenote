import { config, selectors } from 'myst-cli';
import type { ISession } from '../session/types.js';
import { rejectedTemplateMessage, resolveSiteTemplate } from '../utils/siteTemplate.js';

/**
 * Apply the site template policy to the `--template` flag of `start` and `build`.
 *
 * - A rejected value is dropped with a warning, so `site.template` applies.
 * - A local path stays in `opts.template`, which skips installing the template's dependencies.
 * - A GitHub zip URL becomes the session's template override, which replaces `site.template` and
 *   keeps the normal install step.
 */
export function applyTemplateFlag<T extends { template?: string }>(session: ISession, opts: T): T {
  if (!opts.template) return opts;
  const resolved = resolveSiteTemplate(opts.template);
  if (resolved.status === 'missing') return { ...opts, template: undefined };
  if (resolved.status === 'rejected') {
    session.log.warn(
      rejectedTemplateMessage('--template', opts.template, resolved.reason, 'site.template'),
    );
    return { ...opts, template: undefined };
  }
  if (!resolved.template.startsWith('https://')) return { ...opts, template: resolved.template };
  session.siteTemplateOverride = resolved.template;
  // The site config is already loaded, so apply the override to it now
  const state = session.store.getState();
  const siteConfig = selectors.selectCurrentSiteConfig(state);
  const path = selectors.selectCurrentSitePath(state);
  if (siteConfig && path) {
    session.store.dispatch(config.actions.receiveSiteConfig({ ...siteConfig, path }));
  }
  return { ...opts, template: undefined };
}
