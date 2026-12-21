import { useState, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { useFetcher } from 'react-router';
import { ChevronDown, Loader2 } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import { TableCell, TableRow } from '@curvenote/design/table';
import type { MystPackageResponse } from '../works.$workId/mystPackageOutline';
import { shouldLoadMystPackage } from '../works.$workId/shouldLoadMystPackage';
import { exportKind } from '../works.$workId/contentKinds';
import { CONTENT_KIND_DISPLAY } from '../works.$workId/contentKindDisplay';

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

/** The Markdown mark, for a page of the package. Wider than tall, so it gets a wider box. */
function MarkdownIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 208 128" fill="currentColor" aria-hidden className={cn(className, 'w-5')}>
      <rect
        x="5"
        y="5"
        width="198"
        height="118"
        rx="15"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
      />
      <path d="M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0l-30-33h20V30h20v35h20z" />
    </svg>
  );
}

const NOTEBOOK_ICON = CONTENT_KIND_DISPLAY.notebook.icon;

function Spinner({ className }: SVGProps<SVGSVGElement>) {
  return <Loader2 className={cn(className, 'animate-spin')} />;
}

/** A row inside the package, lined up under the package's name. */
function SubRow({
  icon: Icon,
  level = 0,
  td,
  children,
}: {
  icon?: IconComponent;
  level?: number;
  td: string;
  children: ReactNode;
}) {
  return (
    <TableRow className="bg-muted/20">
      <TableCell colSpan={4} className={cn(td, 'py-2')}>
        <div
          className="flex gap-2 items-center text-muted-foreground"
          style={{ paddingLeft: `calc(2.75rem + ${level}rem)` }}
        >
          {Icon && <Icon className="size-4 shrink-0" />}
          <span>{children}</span>
        </div>
      </TableCell>
    </TableRow>
  );
}

/**
 * The version's Curvenote web package, as a row that opens to list the package's pages and the
 * files it offers. The contents load from the package's config.json the first time it opens.
 * Show it only for a version that contains MyST (`workContainsMyst`): the contents route answers
 * 404 for any other, and a fetcher error would replace the whole page with its error boundary.
 */
export function WebPackageRows({
  version,
  td,
  slotColumn,
  sizeColumn,
  underName,
  icon,
}: {
  version: { id: string; work_id: string };
  td: string;
  /** Classes for the Slot and Size columns, which hide when the card is narrow. */
  slotColumn: string;
  sizeColumn: string;
  /** What goes under the package's name while those columns are hidden. */
  underName: ReactNode;
  /** The package's icon, drawn like the other files' icons. */
  icon: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const fetcher = useFetcher<MystPackageResponse>();
  const result = fetcher.state === 'idle' ? fetcher.data : undefined;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && shouldLoadMystPackage('open', fetcher.state, fetcher.data)) {
      fetcher.load(`/app/works/${version.work_id}/versions/${version.id}/myst-package`);
    }
  }

  return (
    <>
      <TableRow>
        <TableCell className={td}>
          <div className="flex gap-4 items-center">
            {icon}
            <div className="min-w-0">
              <ui.Button
                type="button"
                variant="link"
                onClick={toggle}
                aria-expanded={open}
                className="h-auto p-0 text-foreground"
              >
                Curvenote Web Package
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-4 transition-transform text-muted-foreground',
                    !open && '-rotate-90',
                  )}
                />
              </ui.Button>
              {underName}
            </div>
          </div>
        </TableCell>
        <TableCell className={cn(td, slotColumn)}>web</TableCell>
        <TableCell className={cn(td, sizeColumn)}>
          <span className="text-muted-foreground">—</span>
        </TableCell>
        <TableCell className={td} />
      </TableRow>
      {open && result === undefined && (
        <SubRow icon={Spinner} td={td}>
          Loading the package contents
        </SubRow>
      )}
      {open && result && 'error' in result && (
        <SubRow td={td}>Couldn’t load the package contents</SubRow>
      )}
      {open && result && !('error' in result) && (
        <>
          <SubRow icon={result.indexNotebook ? NOTEBOOK_ICON : MarkdownIcon} td={td}>
            Abstract
          </SubRow>
          {result.pages.map((page, index) => (
            <SubRow
              key={`page-${index}`}
              icon={page.notebook ? NOTEBOOK_ICON : MarkdownIcon}
              level={Math.max(0, page.level - 1)}
              td={td}
            >
              {page.title}
            </SubRow>
          ))}
          {result.files.map((file) => (
            <SubRow
              key={`file-${file.filename}`}
              icon={CONTENT_KIND_DISPLAY[exportKind(file)].icon}
              td={td}
            >
              {file.filename}
            </SubRow>
          ))}
        </>
      )}
    </>
  );
}
