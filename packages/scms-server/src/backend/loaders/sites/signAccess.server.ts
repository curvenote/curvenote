import { error401, error403, httpError, site, work } from '@curvenote/scms-core/server';
import type { SiteContext } from '../../context.site.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { isInactiveAccount } from '../../inactiveAccount.server.js';
import { userHasSiteScope, userHasWorkScope } from '../../scopes.helpers.server.js';
import { dbGetUserWorkRoles } from '../works/get.server.js';
import { isPlainName, isUuid } from '../../cdnKeys.js';

function hostnameOf(cdn: string | null | undefined): string | undefined {
  if (!cdn) return undefined;
  try {
    return new URL(cdn).hostname;
  } catch {
    return undefined;
  }
}

/**
 * The URL prefix `baseUrl` names, normalized, if it has the one shape `/sign` signs:
 * `https://<private CDN host>/<cdn_key>/…`. The host must equal a key of
 * `api.privateCDNSigningInfo` (not contain it), with no port, credentials, query or fragment; no
 * path segment may be empty (but the last), `.` or `..` (also percent-encoded), or hold `\` or a
 * control character; the first segment is the `cdn_key` and must be a UUID. A bare `/<cdn_key>`
 * gets its trailing slash, so the prefix never covers a longer key. Throws 400 otherwise.
 */
function parseSignablePrefix(
  ctx: SiteContext,
  baseUrl: string,
): { url: string; hostname: string; cdnKey: string } {
  const refuse = () =>
    httpError(400, 'baseUrl must be a folder under a cdn_key on the private CDN');
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw refuse();
  }
  const hosts = Object.keys(ctx.$config.api.privateCDNSigningInfo ?? {}).map((h) =>
    h.toLowerCase(),
  );
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    !hosts.includes(url.hostname) ||
    /[?#\\]/.test(baseUrl)
  ) {
    throw refuse();
  }
  // The parser resolves dot segments, so check the path as the caller wrote it
  const rawPath = baseUrl.slice(baseUrl.indexOf('/', 'https://'.length) + 1);
  if (baseUrl.indexOf('/', 'https://'.length) < 0) throw refuse();
  const rawSegments = rawPath.split('/');
  rawSegments.forEach((segment, index) => {
    // The last segment may be empty: the trailing slash of a folder
    if (segment === '' && index === rawSegments.length - 1) return;
    if (!isPlainName(segment, { barePercent: false })) throw refuse();
  });
  let pathname = url.pathname;
  const [cdnKey, ...rest] = pathname.slice(1).split('/');
  if (!isUuid(cdnKey)) throw refuse();
  if (rest.length === 0) pathname = `${pathname}/`;
  return { url: `${url.origin}${pathname}`, hostname: url.hostname, cdnKey };
}

/**
 * The prefix `POST /v1/sites/:siteName/sign` may sign for this caller, normalized.
 *
 * `baseUrl` must have the shape `parseSignablePrefix` accepts (400 otherwise): the server's own
 * signing (`signCdnHost`) signs `<private cdn>/<cdn_key>/`, and nothing shorter. Then (403
 * otherwise) a work version of this site (of its content work, or of a submission to it) must use
 * that `cdn_key` on the requested host, and the caller must be able to read every work version that
 * uses it: one of the site's content work, one of a submission to this site that they submitted
 * (`Submission.submitted_by_id`) or whose site submissions they may read (`site:submissions:read`),
 * or one of a work they may read (`work:read`; a system admin passes). A key that another work also
 * names is refused unless the caller may read that one too. A job handshake never signs: no worker calls this route, and under
 * `off` and `log` its user is the service account.
 */
export async function assertSignablePrefixForSite(
  ctx: SiteContext,
  baseUrl: string,
): Promise<string> {
  const prefix = parseSignablePrefix(ctx, baseUrl);
  if (ctx.authorized.handshake) throw error403('Job tokens cannot sign CDN prefixes');
  const user = ctx.user;
  if (!user || isInactiveAccount(user)) throw error401();

  const prisma = await getPrismaClient();
  const versions = await prisma.workVersion.findMany({
    where: { cdn_key: prefix.cdnKey },
    select: {
      work_id: true,
      cdn: true,
      submissionVersions: {
        select: { submission: { select: { site_id: true, submitted_by_id: true } } },
      },
    },
  });
  const refuse = () => error403('You may not sign this prefix on this site');
  const onThisSite = (version: (typeof versions)[number]) =>
    version.work_id === ctx.site.content_id ||
    version.submissionVersions.some(({ submission }) => submission.site_id === ctx.site.id);
  if (!versions.some((v) => onThisSite(v) && hostnameOf(v.cdn) === prefix.hostname)) {
    throw refuse();
  }

  const readsSiteSubmissions = userHasSiteScope(user, site.submissions.read, ctx.site.id);
  const workReaders = new Map<string, boolean>();
  for (const version of versions) {
    if (version.work_id === ctx.site.content_id) continue;
    const readOnThisSite = version.submissionVersions.some(
      ({ submission }) =>
        submission.site_id === ctx.site.id &&
        (readsSiteSubmissions || submission.submitted_by_id === user.id),
    );
    if (readOnThisSite) continue;
    if (!workReaders.has(version.work_id)) {
      const work_roles = await dbGetUserWorkRoles(user.id, version.work_id);
      workReaders.set(
        version.work_id,
        userHasWorkScope({ ...user, work_roles }, work.id.read, version.work_id),
      );
    }
    if (!workReaders.get(version.work_id)) throw refuse();
  }
  return prefix.url;
}
