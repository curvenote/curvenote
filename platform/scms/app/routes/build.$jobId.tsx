import type { Route } from './+types/build.$jobId';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import type { Context } from '@curvenote/scms-server';
import {
  withContext,
  getPrismaClient,
  createPreviewToken,
  signPrivateUrls,
  sites,
  jobs,
  siteWorkWorkVersionWithWorkSelect,
  userHasSiteScope,
  userHasWorkScope,
  isInactiveAccount,
} from '@curvenote/scms-server';
import {
  cn,
  formatDate,
  error404,
  httpError,
  coerceToObject,
  getStatusDotClasses,
  SiteLogo,
  useTheme,
  ThemeSwitcher,
  KnownJobTypes,
  scopes,
} from '@curvenote/scms-core';
import { CurvenoteLogo, CurvenoteText } from '@curvenote/icons';
import type { JobStatus } from '@curvenote/scms-db';
import { Checks } from '@curvenote/check-ui';
import { Theme, ThemeProvider } from '@curvenote/render-base';
import { CHECK_DOCS_RENDERERS } from '../components/check-docs-renderers';
import {
  FileClock,
  Folder,
  FolderGit2,
  FolderKey,
  GitBranch,
  GitCommitHorizontal,
  Server,
  TerminalSquare,
  Wifi,
  KeyRound,
  AsteriskSquare,
  Image as ImageIcon,
} from 'lucide-react';
import type { SiteDTO } from '@curvenote/common';
import { Link } from 'react-router';

/**
 * The submission version this job built: the one whose `job_id` is the job, read from the database. Never a version named in the job's results or payload, which the job's owner
 * writes.
 */
async function dbGetSubmissionVersionForJob(jobId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findUnique({
    where: { job_id: jobId },
    include: {
      submission: {
        include: {
          kind: true,
          // No `tags` include: the DTO built from this row never leaves the
          // loader — only `name` and `links.html` are read — so it does not
          // need the site tag catalog. See `formatSiteDTO`.
          site: { include: { submissionKinds: true, collections: true, domains: true } },
        },
      },
      work_version: {
        select: { ...siteWorkWorkVersionWithWorkSelect, date: true },
      },
    },
  });
}

type DBO = Exclude<Awaited<ReturnType<typeof dbGetSubmissionVersionForJob>>, null>;

/**
 * The site the job's payload names (`site` or `journal`, written by the job's creator), only when
 * it is public or the viewer holds `site:read` on it; otherwise undefined.
 */
async function getViewableSite(ctx: Context, siteName: unknown): Promise<SiteDTO | undefined> {
  if (typeof siteName !== 'string' || !siteName) return undefined;
  const dbo = await sites.dbGetSite(siteName);
  if (!dbo || !dbo.metadata) return undefined;
  // An inactive account's credential never elevates: it reads a private site the
  // way an anonymous viewer does
  if (
    dbo.private &&
    (!ctx.user ||
      isInactiveAccount(ctx.user) ||
      !userHasSiteScope(ctx.user, scopes.site.read, dbo.id))
  )
    return undefined;
  return sites.formatSiteDTO(ctx, dbo);
}

/**
 * Whether the viewer may read the submission of the version linked to the job. Reading the job
 * is not enough: the viewer must have submitted the submission (`Submission.submitted_by_id`, not
 * the version's own submitter), hold read on its work, or hold `site:submissions:read` on its
 * site (a system admin passes both helpers).
 */
function viewerMayReadSubmission(ctx: Context, dbo: DBO): boolean {
  const user = ctx.user;
  // An inactive account's credential never elevates: a session minted before the
  // account was disabled, marked pending or sent for approval reads the job as anonymous
  if (!user || isInactiveAccount(user)) return false;
  const { submission } = dbo;
  if (submission.submitted_by_id === user.id) return true;
  if (userHasWorkScope(user, scopes.work.id.read, submission.work_id)) return true;
  return userHasSiteScope(user, scopes.site.submissions.read, submission.site_id);
}

function formatSubmissionVersionDTO(ctx: Context, dbo: DBO) {
  const site = sites.formatSiteDTO(ctx, dbo.submission.site);
  const signature = createPreviewToken(
    dbo.submission_id,
    ctx.$config.api.previewIssuer,
    ctx.$config.api.previewSigningSecret,
  );
  const { cdn, cdn_key } = dbo.work_version;

  let thumbnail: string | undefined;
  if (cdn && cdn_key) {
    const { thumbnail: thumbnailUrl } = signPrivateUrls(
      ctx,
      { cdn, key: cdn_key },
      ctx.asApiUrl(
        `/sites/${site.name}/works/${dbo.work_version.work_id}/versions/${dbo.work_version_id}/thumbnail`,
      ),
      ctx.asApiUrl(
        `/sites/${site.name}/works/${dbo.work_version.work_id}/versions/${dbo.work_version_id}/social`,
      ),
    );
    thumbnail = thumbnailUrl;
  }

  const renderServiceUrl = ctx.$config.app?.renderServiceUrl;

  return {
    id: dbo.id,
    submission_id: dbo.submission_id,
    status: dbo.status,
    date_created: dbo.date_created,
    kind: dbo.submission.kind,
    work_version: {
      title: dbo.work_version.title,
      description: dbo.work_version.description,
      authors: dbo.work_version.authors,
      doi: dbo.work_version.doi ?? dbo.work_version.work.doi,
      date: dbo.work_version.date,
      cdn,
      cdn_key,
    },
    links: {
      submission: ctx.asApiUrl(
        `/sites/${dbo.submission.site.name}/submissions/${dbo.submission.id}`,
      ),
      site: ctx.asApiUrl(`/sites/${dbo.submission.site.name}`),
      admin: ctx.asBaseUrl(
        `/app/sites/${dbo.submission.site.name}/submissions/${dbo.submission.id}`,
      ),
      preview: `${renderServiceUrl || site.links.html}/previews/${dbo.id}?preview=${signature}`,
      thumbnail,
    },
  };
}

export async function loader(args: any) {
  const ctx = await withContext(args);

  const { jobId } = args.params;
  if (!jobId) throw httpError(400, 'Missing jobId');
  const accessRow = await jobs.dbGetJobForAccess(jobId);
  if (!accessRow) throw error404();

  // Anyone who may not read the job sees its status and nothing more, taken from the access row:
  // no DTO is built and nothing is signed for them. A handshake is never a reader here:
  // this route does not opt in to job handshakes, and under `off` and `log` withContext still
  // resolves one to the service account
  if (ctx.authorized.handshake || !(await jobs.canReadJob(ctx, accessRow))) {
    return {
      job: {
        id: accessRow.id,
        job_type: accessRow.job_type,
        status: accessRow.status,
        date_created: accessRow.date_created,
        date_modified: accessRow.date_modified,
        payload: {},
        results: {},
        messages: [],
      },
      site: undefined,
      submissionVersion: undefined,
      canViewDetails: false,
      signedIn: !!ctx.user,
    };
  }

  const job = await jobs.get(ctx, jobId);
  const payload = coerceToObject(job.payload);
  const site = await getViewableSite(ctx, payload.site ?? payload.journal);

  // A reader of the job who may not read the linked submission gets the job's report only
  const dbo = await dbGetSubmissionVersionForJob(job.id);
  const submissionVersion =
    dbo && viewerMayReadSubmission(ctx, dbo) ? formatSubmissionVersionDTO(ctx, dbo) : undefined;

  return {
    job,
    site,
    submissionVersion,
    canViewDetails: true,
    signedIn: !!ctx.user,
  };
}

function Thumbnail({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  return (
    <div className={cn('relative bg-muted', className)}>
      <div className="flex absolute inset-0 justify-center items-center opacity-60 text-muted-foreground">
        <ImageIcon className="w-10 h-10" />
      </div>
      <div
        className="absolute inset-0 z-10 bg-cover"
        title={alt}
        style={{ backgroundImage: src ? `url("${src}")` : undefined }}
      />
    </div>
  );
}

function MiniPanelItem({ title, content }: { title: string; content: React.ReactNode }) {
  return (
    <div>
      <div className="font-light text-muted-foreground">{title}</div>
      <div className="flex gap-1 items-center mt-1 text-sm">{content}</div>
    </div>
  );
}

function PreviewAndArtifacts({
  sv,
}: {
  sv: ReturnType<typeof formatSubmissionVersionDTO> | undefined;
}) {
  if (!sv) return null;
  return (
    <div className="flex flex-wrap gap-4 items-center shrink lg:items-start lg:flex-col">
      {sv && (
        <div className="">
          <a
            href={sv.links.preview}
            className="inline-block px-4 py-2 text-center text-white align-middle rounded-md transition-shadow duration-150 hover:text-white bg-curvenote-blue hover:shadow-md dark:hover:shadow-dark-visible"
            target="_blank"
            rel="noreferrer noopener"
          >
            Preview
            <ArrowTopRightOnSquareIcon className="inline-block w-5 h-5 stroke-[1.5px] ml-1 align-text-bottom" />
          </a>
        </div>
      )}
      {sv.work_version && (
        <div>
          <div className="font-light text-muted-foreground">doi</div>
          <div className="font-mono text-sm">
            {!sv.work_version?.doi ? 'none' : sv.work_version?.doi}
          </div>
        </div>
      )}
      {sv && (
        <div>
          <div className="font-light text-muted-foreground">For Editors</div>
          <div className="space-y-1">
            <div className="font-mono text-sm">
              {' '}
              <Link
                title={sv.submission_id}
                className="underline"
                to={sv.links.admin}
                target="_blank"
                rel="noreferrer noopener"
              >
                submission
                <ArrowTopRightOnSquareIcon className="inline-block ml-1 w-4 h-4 align-text-bottom" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getRetentionPolicyText(cdn: string) {
  const hostname = new URL(cdn).hostname;
  if (hostname.startsWith('localhost')) return 'local storage';
  else if (hostname.startsWith('cdn') || hostname.startsWith('pub'))
    return 'public CDN, long term retention policy with archival';
  else if (hostname.startsWith('prv')) return 'private CDN, long term retention policy';
  else if (hostname.startsWith('tmp')) return 'temporary CDN, 30-day retention policy';
  return undefined;
}

export default function BuildScreen({ loaderData }: Route.ComponentProps) {
  const { job, site, submissionVersion: sv, canViewDetails, signedIn } = loaderData;
  const [adminTheme] = useTheme();
  const mystTheme: Theme = adminTheme === 'dark' ? Theme.dark : Theme.light;

  const payload = coerceToObject(job.payload) as {
    key: string;
    source?: {
      repo: string;
      branch: string;
      commit: string;
      path: string;
    };
  };
  const source = payload.source;
  const results = coerceToObject(job.results);

  const wv = sv?.work_version;
  const retentionPolicy = wv && wv.cdn ? getRetentionPolicyText(wv.cdn) : undefined;

  return (
    <div className="relative flex flex-col *:border-b-[1px] *:border-border min-h-screen">
      <div className="w-full">
        <div className="p-2 max-w-[1280px] mx-auto flex justify-between">
          <div className="flex flex-col gap-2 justify-center items-center p-4 max-w-max">
            <CurvenoteLogo fill="" className="text-curvenote-blue dark:text-white md:hidden" />
            <CurvenoteText
              fill=""
              className="hidden text-curvenote-blue dark:text-white md:block"
            />
          </div>
          <div className="flex justify-center grow">
            <div className="flex items-center">
              <ThemeSwitcher />
            </div>
          </div>
          {site && (
            <div className="flex p-4 justify-center sm:justify-end sm:basis-[262px]">
              <div>
                <div className="flex justify-center">
                  <SiteLogo
                    className="object-cover h-7 sm:h-10"
                    alt={site.title ?? ''}
                    logo={site.logo}
                    logo_dark={site.logo_dark}
                  />
                </div>
                <div className="hidden pt-1 text-muted-foreground sm:flex">{site.title}</div>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="w-full grow">
        <div className="w-full max-w-[1280px] mx-auto flex flex-col items-center px-4 py-8 space-y-4">
          <div className="flex flex-col gap-4 w-full xl:gap-12 md:py-8 xl:py-24 md:flex-row">
            <div className="sm:basis-1/3 sm:min-w-[340px] grow lg:grow-0">
              <>
                {!wv && (
                  <div className="border-[1px] border-black dark:border-muted-foreground flex flex-col rounded-lg overflow-hidden">
                    <div className="flex relative justify-center bg-muted">
                      <Thumbnail
                        className="w-full h-[260px]"
                        alt="thumbnail image"
                        src="https://source.unsplash.com/random/featured/?patience"
                      />
                    </div>
                    <div className="flex p-1 px-3 text-sm bg-muted text-muted-foreground">
                      <div className="font-semibold small-caps">Work Unavailable</div>
                      <div className="pl-2 ml-2 font-light border-l border-background">
                        Image courtesy of Unsplash
                      </div>
                    </div>
                  </div>
                )}
                {wv && (
                  <a
                    className="border-[1px] border-black dark:border-muted-foreground flex flex-col rounded-lg overflow-hidden cursor-pointer"
                    href={sv.links.preview}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <div className="flex relative justify-center bg-muted">
                      <Thumbnail
                        className="w-full h-[200px]"
                        alt="thumbnail image"
                        src={sv?.links.thumbnail}
                      />
                    </div>
                    <div className="flex p-1 px-3 text-sm bg-muted text-muted-foreground">
                      <div className="font-semibold small-caps">{sv?.kind.name ?? ' '}</div>
                      {wv?.date && (
                        <div className="pl-2 ml-2 font-light border-l border-background">
                          <span className="">{formatDate(wv.date)}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="text-lg font-semibold">{wv?.title ?? ' '}</div>
                      <div className="text-sm text-muted-foreground">{wv?.description ?? ' '}</div>
                      <div className="text-sm">{wv ? wv?.authors.join(', ') : ' '}</div>
                    </div>
                  </a>
                )}
                <div className="flex py-6 lg:hidden">
                  <PreviewAndArtifacts sv={sv} />
                </div>
              </>
            </div>
            <div className="flex flex-col gap-4 grow basis-5/12">
              <div className="flex flex-col gap-4 md:justify-between md:w-full sm:gap-8 md:gap-4 sm:flex-row md:flex-col lg:gap-1 lg:flex-row">
                <MiniPanelItem
                  title="Build Status"
                  content={
                    <>
                      <div
                        className={cn(
                          'inline-block w-2 h-2 bg-green-600 rounded-full',
                          getStatusDotClasses(job.status as JobStatus),
                        )}
                      />
                      {job.status}
                    </>
                  }
                />
                <MiniPanelItem
                  title="Submission Status"
                  content={
                    <>
                      <div
                        className={cn(
                          'inline-block w-2 h-2 rounded-full',
                          sv?.status ? getStatusDotClasses(sv.status) : 'bg-muted-foreground',
                        )}
                      />
                      {sv?.status ?? 'unknown'}
                    </>
                  }
                />
                <MiniPanelItem
                  title="Timestamp"
                  content={formatDate(job.date_modified ?? job.date_created, 'MMM dd, y HH:mm:ss')}
                />
              </div>
              {!canViewDetails && (
                <div className="text-sm text-muted-foreground">
                  {signedIn ? (
                    <>You don&rsquo;t have access to this build&rsquo;s report</>
                  ) : (
                    <Link className="underline" to="/login">
                      Sign in to see this build&rsquo;s report
                    </Link>
                  )}
                </div>
              )}
              <div>
                <div className="font-light text-muted-foreground">Submission</div>
                <div className="mt-1 space-y-2 text-foreground">
                  {payload?.key && (
                    <div className="flex items-center font-mono text-sm" title="submission id">
                      <KeyRound className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      {payload?.key}
                    </div>
                  )}
                  {!payload?.key && (
                    <div
                      className="flex items-center font-mono text-sm"
                      title="submission version id"
                    >
                      <AsteriskSquare className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      {sv?.id}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <div className="font-light text-muted-foreground">Source</div>
                <div className="mt-1 space-y-2 font-mono text-sm text-foreground cursor-default">
                  <div>
                    {job.job_type === KnownJobTypes.CLI_CHECK ? (
                      <span title="submitted from command line">
                        <TerminalSquare className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                        command line
                      </span>
                    ) : (
                      <span title="submitted online">
                        <Wifi className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                        online
                      </span>
                    )}
                  </div>
                  {source?.repo && (
                    <div className="flex items-center" title="source repository">
                      <FolderGit2 className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      <a
                        className="underline"
                        href={`https://${source.repo}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {source.repo}
                      </a>
                    </div>
                  )}
                  {source?.branch && (
                    <div className="flex items-center" title="source branch">
                      <GitBranch className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      <a
                        className="underline"
                        href={`https://${source.repo}/tree/${source.branch}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {source.branch}
                      </a>
                    </div>
                  )}
                  {source?.commit && (
                    <div className="flex items-center" title="source commit">
                      <GitCommitHorizontal className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      <a
                        className="underline"
                        href={`https://${source.repo}/commit/${source.commit}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {source.commit}
                      </a>
                    </div>
                  )}
                  {source?.path && (
                    <div className="flex items-center" title="source path">
                      <Folder className="inline-block w-5 h-5 stroke-[1.5px] mr-2 text-muted-foreground" />
                      {source.path}
                    </div>
                  )}
                </div>
              </div>
              {wv && (
                <div>
                  <div className="font-light text-muted-foreground">Storage</div>
                  <div className="mt-1 space-y-2 text-foreground">
                    <div className="flex items-center font-mono text-sm" title="CDN storage key">
                      <FolderKey className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      {wv.cdn_key}
                    </div>
                    <div
                      className="flex items-center font-mono text-sm"
                      title="CDN storage location"
                    >
                      <Server className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                      {wv.cdn}
                    </div>
                    {retentionPolicy && (
                      <div
                        className="flex items-center text-sm text-muted-foreground"
                        title="storage class and retention policy"
                      >
                        <FileClock className="inline-block w-5 h-5 stroke-[1.5px] mr-2 stroke-muted-foreground" />
                        {retentionPolicy}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="hidden lg:flex">
              <PreviewAndArtifacts sv={sv} />
            </div>
          </div>
        </div>
      </div>
      {results.checks?.report && (
        <div className="w-full grow">
          <div className="w-full h-full max-w-[1280px] mx-auto flex flex-col items-center justify-center px-4 py-6 md:py-16 space-y-4">
            <div className="flex justify-start w-full">
              <div id="checks" className="text-xl font-semibold">
                Checks
              </div>
            </div>
            <ThemeProvider theme={mystTheme} setTheme={() => ({})} renderers={CHECK_DOCS_RENDERERS}>
              <Checks
                className="w-full"
                date_created={job.date_created}
                results={results.checks?.report ?? []}
              />
            </ThemeProvider>
          </div>
        </div>
      )}
      <div className="w-full grow bg-curvenote-blue dark:bg-background">
        <div className="w-full h-full max-w-[1280px] mx-auto flex flex-col items-center justify-center px-4 py-8 space-y-4">
          <div className="flex justify-center">
            <CurvenoteText fill="#ffffff" />
          </div>
        </div>
      </div>
    </div>
  );
}
