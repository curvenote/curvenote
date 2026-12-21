import type { Route } from './+types/route';
import type { ComponentType, ReactNode, SVGProps } from 'react';
import { useRouteLoaderData, useSearchParams } from 'react-router';
import { Download } from 'lucide-react';
import {
  cn,
  PageFrame,
  VersionMenu,
  buildWorkVersionNumberByIdMap,
  formatBytes,
  formatDate,
  getBrandingFromMetaMatches,
  workContainsMyst,
  joinPageTitle,
  ui,
} from '@curvenote/scms-core';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@curvenote/design/table';
import type { loader as workLayoutLoader } from '../works.$workId/route';
import { useWorkCrumbs } from '../works.$workId/useWorkCrumbs';
import {
  asRecord,
  getFileLabel,
  getVersionFiles,
  latestPublishedVersion,
} from '../works.$workId/versionFiles';
import { fileKind } from '../works.$workId/contentKinds';
import { CONTENT_KIND_DISPLAY } from '../works.$workId/contentKindDisplay';
import { WebPackageRows } from './WebPackageRows';

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Work Files', branding.title) }];
};

const th = cn(
  'h-auto px-5 py-2.5 text-xs font-medium tracking-wide text-muted-foreground uppercase',
);
const td = cn('px-5 py-3 whitespace-normal');
/**
 * The Slot and Size columns show only when the card is wide enough for them (container queries,
 * so they follow the card, whose width depends on the side menus). Otherwise they go on a line
 * under the file's name.
 */
const slotColumn = cn('hidden @xl:table-cell');
const sizeColumn = cn('hidden @md:table-cell');

/** The slot and size under a file's name, each while its own column is hidden. */
function UnderName({ slot, size }: { slot?: string; size?: string }) {
  return (
    <p className="text-sm text-muted-foreground @xl:hidden">
      {slot}
      {size && (
        <span className="@md:hidden">
          {slot ? ' · ' : ''}
          {size}
        </span>
      )}
    </p>
  );
}

type FileRow = {
  key: string;
  name: string;
  label?: string;
  type?: string;
  slot?: string;
  order?: number;
  size?: number;
  signedUrl?: string;
};

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** A file name without its extension, as an upload's default label is. */
function stem(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The version's `metadata.files` as rows, by slot, then their order in the slot, then name. */
function fileRows(files: Record<string, unknown>): FileRow[] {
  return Object.entries(files)
    .flatMap(([key, value]) => {
      const file = asRecord(value);
      if (!file) return [];
      return [
        {
          key,
          name: getFileLabel(key, file),
          label: str(file.label),
          type: str(file.type),
          slot: str(file.slot),
          order: num(file.order),
          size: num(file.size),
          signedUrl: str(file.signedUrl),
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.slot ?? '').localeCompare(b.slot ?? '') ||
        (a.order ?? Infinity) - (b.order ?? Infinity) ||
        a.name.localeCompare(b.name),
    );
}

/** A file's icon, where a thumbnail could later go. */
function FileTile({ icon: Icon }: { icon: ComponentType<SVGProps<SVGSVGElement>> }) {
  return <Icon className="size-7 shrink-0 text-muted-foreground" strokeWidth={1.5} />;
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

export default function WorkFiles() {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const [searchParams] = useSearchParams();
  const breadcrumbs = useWorkCrumbs('Files');
  const versions = layout?.versions ?? [];
  const latest = latestPublishedVersion(versions);
  const version =
    versions.find((v) => v.id === searchParams.get('version')) ?? latest ?? versions[0] ?? null;
  const numberById = buildWorkVersionNumberByIdMap(versions);
  const hasMyst = !!version && workContainsMyst(version);
  const rows = version ? fileRows(getVersionFiles(version)) : [];

  const about = !version
    ? 'This work has no versions yet.'
    : version.draft
      ? `A draft, started ${formatDate(version.date_created)}.`
      : version.id === latest?.id
        ? `The latest version, created ${formatDate(version.date_created)}.`
        : `Created ${formatDate(version.date_created)}.`;

  return (
    <PageFrame
      title="Files"
      subtitle="What this work is made of: its Curvenote web package and the files uploaded with it."
      breadcrumbs={breadcrumbs}
      containerClassName="space-y-8"
    >
      <ui.Section>
        {/* Its own heading row rather than ui.SectionHead, so the description wraps under the
            version menu when the card is narrow. */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 justify-between items-center px-5 py-4 border-b">
          <h2 className="flex text-base font-semibold">
            {!version ? (
              'Files'
            ) : versions.length > 1 ? (
              <VersionMenu
                viewingId={version.id}
                hrefFor={(id) => `?version=${id}`}
                versions={versions.map((v) => ({
                  id: v.id,
                  number: numberById[v.id],
                  detail: `${v.draft ? 'Draft · ' : ''}${formatDate(v.date_created)}`,
                }))}
              />
            ) : (
              `Version ${numberById[version.id]}`
            )}
          </h2>
          <p className="m-0 text-sm text-muted-foreground">{about}</p>
        </div>
        <div className="overflow-x-auto @container">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className={th}>File</TableHead>
                <TableHead className={`${th} ${slotColumn} w-36`}>Slot</TableHead>
                <TableHead className={`${th} ${sizeColumn} w-24`}>Size</TableHead>
                <TableHead className={`${th} w-12`}>
                  <span className="sr-only">Download</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {version && !hasMyst && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className={`${td} text-muted-foreground`}>
                    This version has no Curvenote web package and no uploaded files.
                  </TableCell>
                </TableRow>
              )}
              {version && hasMyst && (
                <WebPackageRows
                  key={version.id}
                  version={version}
                  td={td}
                  slotColumn={slotColumn}
                  sizeColumn={sizeColumn}
                  underName={<UnderName slot="web" />}
                  icon={<FileTile icon={CONTENT_KIND_DISPLAY.myst.icon} />}
                />
              )}
              {rows.map((row) => {
                const { icon } = CONTENT_KIND_DISPLAY[fileKind(row) ?? 'other'];
                return (
                  <TableRow key={row.key}>
                    <TableCell className={td}>
                      <div className="flex gap-4 items-center">
                        <FileTile icon={icon} />
                        <div className="min-w-0">
                          <div className="font-medium [overflow-wrap:anywhere]">{row.name}</div>
                          {row.label && row.label !== stem(row.name) && (
                            <p className="text-sm text-muted-foreground">{row.label}</p>
                          )}
                          <UnderName
                            slot={row.slot}
                            size={row.size != null ? formatBytes(row.size) : undefined}
                          />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className={`${td} ${slotColumn}`}>
                      {row.slot ?? <Muted>—</Muted>}
                    </TableCell>
                    <TableCell className={`${td} ${sizeColumn} whitespace-nowrap tabular-nums`}>
                      {row.size != null ? formatBytes(row.size) : <Muted>—</Muted>}
                    </TableCell>
                    <TableCell className={td}>
                      {row.signedUrl && (
                        <a
                          href={row.signedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Download ${row.name}`}
                          className="inline-flex text-muted-foreground hover:text-foreground"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </ui.Section>
    </PageFrame>
  );
}
