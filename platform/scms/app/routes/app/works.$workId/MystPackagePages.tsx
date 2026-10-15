import { Loader2 } from 'lucide-react';
import type { MystPackageResponse } from './mystPackageOutline';

export function MystPackagePages({ result }: { result: MystPackageResponse | undefined }) {
  if (result === undefined) {
    return (
      <span className="flex gap-2 items-center text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
        Loading pages
      </span>
    );
  }
  if ('error' in result) {
    return <span className="text-muted-foreground">Couldn't load the package contents</span>;
  }
  const pageCount = result.pages.length + 1;
  return (
    <div>
      <ul className="ml-[7px] space-y-1 border-l pl-4 text-muted-foreground">
        <li>Abstract</li>
        {result.pages.map((page, index) => (
          <li key={index} style={{ paddingLeft: `${Math.max(0, page.level - 1)}rem` }}>
            {page.title}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-right text-muted-foreground">
        {pageCount} {pageCount === 1 ? 'page' : 'pages'} in this package
      </p>
    </div>
  );
}
