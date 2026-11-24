import { Link } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { WorkVersionContentKindCount } from '../works.$workId/contentKinds';
import { CONTENT_KIND_DISPLAY } from '../works.$workId/contentKindDisplay';

/**
 * One icon per kind of content in the latest version, as a stack of overlapping chips that
 * spread apart on hover. Each chip says how many files of its kind there are; clicking anywhere
 * on the stack opens the work's Files page.
 */
export function WorkContentKinds({
  kinds,
  filesUrl,
}: {
  kinds: WorkVersionContentKindCount[];
  filesUrl: string;
}) {
  if (kinds.length === 0) return null;
  const descriptions = kinds.map(({ kind, count }) => CONTENT_KIND_DISPLAY[kind].describe(count));
  return (
    <Link
      to={filesUrl}
      aria-label={`Files: ${descriptions.join(', ')}`}
      className="group inline-flex items-center p-1 rounded-md"
    >
      {kinds.map(({ kind }, index) => {
        const { icon: Icon } = CONTENT_KIND_DISPLAY[kind];
        return (
          <ui.Tooltip key={kind}>
            <ui.TooltipTrigger asChild>
              <span
                style={{ zIndex: kinds.length - index }}
                className="flex relative justify-center items-center -ml-2.5 rounded-md border shadow-xs transition-all duration-200 ease-out first:ml-0 size-8 border-stone-200 bg-background text-muted-foreground group-hover:-ml-px group-hover:first:ml-0 hover:text-foreground dark:border-stone-600"
              >
                <Icon className="size-4" aria-hidden />
              </span>
            </ui.TooltipTrigger>
            <ui.TooltipContent>
              <p>{descriptions[index]}</p>
            </ui.TooltipContent>
          </ui.Tooltip>
        );
      })}
    </Link>
  );
}
