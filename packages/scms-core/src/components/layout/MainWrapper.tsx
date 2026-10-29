import { createContext, useContext } from 'react';
import { cn } from '../../utils/index.js';
import { StatusBarContent } from './StatusBarContent.js';

/** Inside a MainWrapper already: a route's layout wraps its pages, and some pages wrap too. */
const InMainWrapper = createContext(false);

/**
 * The page column beside the menus: the page, then the status bar stuck to the bottom of
 * the window. Inside another one it adds nothing, so there is one column and one status bar.
 */
export function MainWrapper({
  children,
  hasSecondaryNav,
  className,
}: {
  children: React.ReactNode;
  /** Kept for callers; the menus lay themselves out beside the page now. */
  hasSecondaryNav?: boolean;
  className?: string;
}) {
  const nested = useContext(InMainWrapper);
  if (nested) {
    return className ? <div className={className}>{children}</div> : <>{children}</>;
  }
  return (
    <InMainWrapper.Provider value={true}>
      <main
        data-name="main-wrapper"
        data-secondary-nav={hasSecondaryNav || undefined}
        className={cn('flex flex-col flex-1 w-full min-w-0 min-h-svh', className)}
      >
        <div className="flex-1 min-w-0">{children}</div>
        <StatusBarContent hasSecondaryNav={hasSecondaryNav} />
      </main>
    </InMainWrapper.Provider>
  );
}
