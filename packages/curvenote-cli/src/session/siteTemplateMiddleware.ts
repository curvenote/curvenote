import type { Middleware } from 'redux';
import { config } from 'myst-cli';
import type { Logger } from 'myst-cli-utils';
import { rejectedTemplateMessage, resolveSiteTemplate } from '../utils/siteTemplate.js';

// Shared by all sessions in the process, so cloned sessions do not repeat a warning
const warned = new Set<string>();

/**
 * Make every site config that reaches the store use a compliant `template`.
 *
 * All site config loads end in `receiveSiteConfig` (first load, `session.reload()` and the
 * reloads while watching), so this is the one place the `site.template` policy is applied.
 * `getOverride` is a template from the `--template` flag that wins over the config file.
 */
export function createSiteTemplateMiddleware(opts: {
  getLogger: () => Logger;
  getOverride: () => string | undefined;
}): Middleware {
  return () => (next) => (action) => {
    if (!config.actions.receiveSiteConfig.match(action)) return next(action);
    const override = opts.getOverride();
    const resolved = resolveSiteTemplate(override ?? action.payload.template);
    if (resolved.status === 'rejected') {
      const key = String(action.payload.template);
      if (!warned.has(key)) {
        warned.add(key);
        opts
          .getLogger()
          .warn(rejectedTemplateMessage('site.template', action.payload.template, resolved.reason));
      }
    }
    return next(
      config.actions.receiveSiteConfig({ ...action.payload, template: resolved.template }),
    );
  };
}
