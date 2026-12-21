import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { data, useFetcher } from 'react-router';
import { ImageOff, RotateCcw } from 'lucide-react';
import { ImageEditor } from '@curvenote/image-editor';
import {
  PageFrame,
  cn,
  error404,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  ui,
} from '@curvenote/scms-core';
import { withAppSiteContext } from '@curvenote/scms-server';
import { useSitesCrumb } from '../../sitesCrumb.js';
import {
  actionUpdateSubmissionSeo,
  loadSubmissionSeo,
  type SubmissionSeoPage,
} from './seo.server.js';
import { SEO_DESCRIPTION_MAX, type SeoField } from './seo.js';
import { seoImageUpload } from './upload.js';
import { Textarea } from '@curvenote/design/textarea';

type LoaderData = SubmissionSeoPage & {
  site: { name: string; title: string };
};

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.update], {
    redirectTo: '/app',
    redirect: true,
  });
  const { submissionId } = args.params;
  if (!submissionId) throw error404();
  const page = await loadSubmissionSeo(ctx, submissionId);
  if (!page) throw error404();
  return {
    ...page,
    site: { name: ctx.site.name, title: ctx.site.title },
  };
}

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.update]);
  const { submissionId } = args.params;
  if (!submissionId) {
    return data({ error: { type: 'general', message: 'Missing submissionId' } }, { status: 400 });
  }
  const formData = await args.request.formData();
  // The images themselves are uploaded through the `seo-images` resource route.
  if (formData.get('intent') === 'seo.update') {
    return actionUpdateSubmissionSeo(ctx, submissionId, formData);
  }
  return data({ error: { type: 'general', message: 'Unknown intent' } }, { status: 400 });
}

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [
    { title: joinPageTitle(loaderData?.title, 'SEO', loaderData?.site.title, branding.title) },
  ];
};

/**
 * How the submission shows up in search, on cards and when it's shared: a description, a
 * thumbnail and a banner. Each starts as what the work was submitted with; set one here and it
 * takes that one's place, until Reset puts the submitted one back.
 */
export default function SubmissionSeoRoute({ loaderData }: { loaderData: LoaderData }) {
  const sitesCrumb = useSitesCrumb();
  const { site, submissionId, title, seo, submitted, url } = loaderData;
  const base = `/app/sites/${site.name}/submissions/${submissionId}`;
  const breadcrumbs = [
    sitesCrumb,
    { label: site.title || site.name, href: `/app/sites/${site.name}` },
    { label: 'Submissions', href: `/app/sites/${site.name}/submissions` },
    { label: title, href: base },
    { label: 'SEO', isCurrentPage: true },
  ];
  const description = seo.description ?? submitted.description;
  const thumbnail = seo.thumbnail ?? submitted.thumbnail;

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="SEO"
      subtitle="How this submission shows up in search, on cards and when it's shared. Each starts as what the work was submitted with."
    >
      {/* Side by side only when the page itself is wide enough; otherwise the previews go below. */}
      <div className="@container mt-4">
        <div className="grid gap-8 @4xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-8 min-w-0">
            <DescriptionField
              value={seo.description}
              submitted={submitted.description}
              version={submitted.version}
            />
            <ImageField
              field="thumbnail"
              title="Thumbnail"
              hint="On cards, in search and in link previews when the article is shared."
              value={seo.thumbnail}
              submitted={submitted.thumbnail}
              version={submitted.version}
              endpoint={`${base}/seo-images`}
              aspect={16 / 9}
              output={1200}
              width={288}
            />
            <ImageField
              field="banner"
              title="Banner"
              hint="Across the top of the article's page. Wide: a figure, a field site, the organism."
              value={seo.banner}
              submitted={submitted.banner}
              version={submitted.version}
              endpoint={`${base}/seo-images`}
              aspect={3}
              output={1800}
              width="100%"
            />
          </div>
          <Previews
            title={title}
            description={description}
            thumbnail={thumbnail}
            url={url}
            site={site.title}
          />
        </div>
      </div>
    </PageFrame>
  );
}

/**
 * One field's frame: its title and hint, where it comes from, and Reset when it's been
 * changed here. `onPeek` is told while Reset is hovered or focused, to show what it brings
 * back.
 */
function FieldFrame({
  field,
  title,
  hint,
  isSet,
  version,
  onPeek,
  children,
}: {
  field: SeoField;
  title: string;
  hint: string;
  isSet: boolean;
  version: string;
  onPeek?: (peeking: boolean) => void;
  children: ReactNode;
}) {
  const from = version ? `version ${version}` : 'the submission';
  return (
    <section aria-labelledby={`seo-${field}`} className="space-y-3">
      <div className="flex flex-wrap gap-x-3 gap-y-1 justify-between items-start">
        <div className="min-w-0">
          <h2 id={`seo-${field}`} className="font-semibold">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {hint}{' '}
            <span className="whitespace-nowrap">
              {isSet ? `Changed from ${from}.` : `As submitted with ${from}.`}
            </span>
          </p>
        </div>
        {isSet && <ResetButton field={field} onPeek={onPeek} />}
      </div>
      {children}
    </section>
  );
}

/** Puts back what the work was submitted with. Its own fetcher, so its state is its own. */
function ResetButton({ field, onPeek }: { field: SeoField; onPeek?: (peeking: boolean) => void }) {
  const fetcher = useFetcher<{ ok?: true; error?: { message: string } }>();
  useToastResult(fetcher, 'Reset to what was submitted');
  useEffect(() => {
    if (fetcher.state !== 'idle') onPeek?.(false);
  }, [fetcher.state, onPeek]);
  return (
    <fetcher.Form method="post">
      <input type="hidden" name="intent" value="seo.update" />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="value" value="" />
      <ui.Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={fetcher.state !== 'idle'}
        className="gap-1.5"
        onMouseEnter={() => onPeek?.(true)}
        onMouseLeave={() => onPeek?.(false)}
        onFocus={() => onPeek?.(true)}
        onBlur={() => onPeek?.(false)}
      >
        <RotateCcw className="size-3.5" aria-hidden />
        Reset to submitted
      </ui.Button>
    </fetcher.Form>
  );
}

function DescriptionField({
  value,
  submitted,
  version,
}: {
  value: string | null;
  submitted: string | undefined;
  version: string;
}) {
  const fetcher = useFetcher<{ ok?: true; error?: { message: string } }>();
  useToastResult(fetcher, 'Description saved');
  const current = value ?? submitted ?? '';
  const [draft, setDraft] = useState(current);
  useEffect(() => setDraft(current), [current]);
  const changed = draft.trim() !== current;

  return (
    <FieldFrame
      field="description"
      title="Description"
      hint="One or two sentences, in plain words, for search results, cards and shares. The abstract stays as it is."
      isSet={value != null}
      version={version}
    >
      <fetcher.Form method="post" className="space-y-2">
        <input type="hidden" name="intent" value="seo.update" />
        <input type="hidden" name="field" value="description" />
        <Textarea
          name="value"
          rows={3}
          maxLength={SEO_DESCRIPTION_MAX}
          value={draft}
          placeholder="What it found, for someone outside the field."
          // One line: Enter does nothing, and pasted line breaks become spaces.
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          onChange={(e) => setDraft(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
        />
        <div className="flex gap-3 justify-between items-center">
          <span className="text-xs tabular-nums text-muted-foreground">
            {draft.length} / {SEO_DESCRIPTION_MAX}
          </span>
          <div className="flex gap-2">
            {changed && (
              <ui.Button type="button" variant="ghost" size="sm" onClick={() => setDraft(current)}>
                Cancel
              </ui.Button>
            )}
            <ui.Button
              type="submit"
              size="sm"
              disabled={!changed || !draft.trim() || fetcher.state !== 'idle'}
            >
              Save description
            </ui.Button>
          </div>
        </div>
      </fetcher.Form>
      {value != null && submitted && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">Submitted:</span> {submitted}
        </p>
      )}
    </FieldFrame>
  );
}

/**
 * A thumbnail or banner in the image editor: click or drop an image to frame it in its
 * aspect, and it's stored as one of the submission's own assets and saved here. While Reset is
 * hovered, the submitted image shows in its place.
 */
function ImageField({
  field,
  title,
  hint,
  value,
  submitted,
  version,
  endpoint,
  aspect,
  output,
  width,
}: {
  field: 'thumbnail' | 'banner';
  title: string;
  hint: string;
  value: string | null;
  submitted: string | undefined;
  version: string;
  /** The `seo-images` route the editor uploads to. */
  endpoint: string;
  aspect: number;
  output: number;
  width: number | string;
}) {
  const fetcher = useFetcher<{ ok?: true; error?: { message: string } }>();
  useToastResult(fetcher, `${title} saved`);
  const [peeking, setPeeking] = useState(false);
  const shown = value ?? submitted;
  // The editor hands back the address it shows; the submission stores the path behind it.
  const stored = useRef(new Map<string, string>());
  const upload = useMemo(
    () =>
      seoImageUpload({
        endpoint,
        field,
        onStored: ({ path, src }) => stored.current.set(src, path),
      }),
    [endpoint, field],
  );

  return (
    <FieldFrame
      field={field}
      title={title}
      hint={hint}
      isSet={value != null}
      version={version}
      onPeek={setPeeking}
    >
      <div className="relative max-w-full" style={{ width }}>
        <ImageEditor
          src={shown}
          shape="rect"
          aspect={aspect}
          output={output}
          width="100%"
          upload={upload}
          words={{
            title,
            noun: field,
            removed:
              value != null && submitted
                ? `The submitted ${field} shows in its place.`
                : `Nothing shows in its place.`,
          }}
          fallback={<NoImage label={`Add a ${field}`} />}
          onChange={(src) => {
            // Removing the image (null) resets it to what was submitted.
            const path = src ? stored.current.get(src) : '';
            if (path === undefined) {
              ui.toastError('Upload the image here first.');
              return;
            }
            fetcher.submit({ intent: 'seo.update', field, value: path }, { method: 'post' });
          }}
        />
        {peeking && (
          <div className="flex absolute inset-0 justify-center items-center border pointer-events-none bg-muted">
            {submitted ? (
              <img src={submitted} alt="" className="object-cover size-full" />
            ) : (
              <NoImage label={`No ${field} was submitted`} />
            )}
            <span className="absolute bottom-2 left-2 px-2 py-0.5 text-xs text-white bg-black/70">
              Submitted{version ? ` with version ${version}` : ''}
            </span>
          </div>
        )}
      </div>
    </FieldFrame>
  );
}

function NoImage({ label }: { label: string }) {
  return (
    <span className="flex flex-col gap-1 justify-center items-center text-xs size-full bg-muted text-muted-foreground">
      <ImageOff className="size-5" aria-hidden />
      {label}
    </span>
  );
}

function ImagePreview({ src, alt, className }: { src?: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div
      className={cn(
        'flex overflow-hidden justify-center items-center max-w-full border bg-muted',
        className,
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          className="object-cover size-full"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="flex flex-col gap-1 items-center text-xs text-muted-foreground">
          <ImageOff className="size-5" aria-hidden />
          No {alt.toLowerCase()}
        </span>
      )}
    </div>
  );
}

/** A search result and a link card, as the description and thumbnail make them. */
function Previews({
  title,
  description,
  thumbnail,
  url,
  site,
}: {
  title: string;
  description: string | undefined;
  thumbnail: string | undefined;
  url: string | undefined;
  site: string;
}) {
  const host = url?.replace(/^https?:\/\//, '');
  return (
    <aside className="w-full max-w-md @4xl:sticky @4xl:top-24 @4xl:self-start">
      <ui.Card className="p-4 gap-6">
        <div>
          <h2 className="mb-2 text-xs font-medium tracking-wider uppercase text-muted-foreground">
            In search
          </h2>
          <div className="p-4 space-y-1 border bg-background">
            <p className="text-xs truncate text-muted-foreground">{host ?? site}</p>
            <p className="text-base leading-snug text-blue-700 line-clamp-2 dark:text-blue-400">
              {title}
            </p>
            <p className="text-sm text-muted-foreground line-clamp-3">
              {description || 'No description: search engines pick their own text from the page.'}
            </p>
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-xs font-medium tracking-wider uppercase text-muted-foreground">
            When it's shared
          </h2>
          <div className="overflow-hidden border bg-background">
            <ImagePreview
              src={thumbnail}
              alt="Thumbnail"
              className="w-full aspect-video border-0"
            />
            <div className="p-3 space-y-0.5 border-t">
              <p className="text-xs uppercase truncate text-muted-foreground">{host ?? site}</p>
              <p className="text-sm font-semibold line-clamp-2">{title}</p>
              {description && (
                <p className="text-xs text-muted-foreground line-clamp-2">{description}</p>
              )}
            </div>
          </div>
        </div>
      </ui.Card>
    </aside>
  );
}

/** A toast when a fetcher's request comes back: the success message, or its error. */
function useToastResult(
  fetcher: { state: string; data?: { ok?: true; error?: { message: string } } },
  success: string,
) {
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.error) ui.toastError(fetcher.data.error.message);
    else if (fetcher.data.ok) ui.toastSuccess(success);
  }, [fetcher.state, fetcher.data, success]);
}
