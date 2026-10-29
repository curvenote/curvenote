import type { CSSProperties, ReactNode } from 'react';
import { cn } from './cn.js';

/**
 * An app's frame: its menus side by side down the left (a {@link SideNav} each: the main
 * one, then one for where you are), and the page beside them (a {@link PageFrame}).
 *
 * With a `topBar` (a {@link TopBar}), the bar runs across the top and the menus and page fill
 * the rest of the height you give the shell. Without one, give the shell a height
 * (`h-[calc(100svh-57px)]` under a 57px header of your own); the menus fill it and only the
 * page scrolls.
 */
export function AppShell({
  menus,
  topBar,
  children,
  className,
}: {
  /** The menus, left to right. A null or false is left out. */
  menus: ReactNode[];
  /** A bar across the top: a TopBar. */
  topBar?: ReactNode;
  /** The page: a PageFrame. */
  children: ReactNode;
  className?: string;
}) {
  const body = (
    <div className={cn('flex min-h-0 flex-1 overflow-hidden', !topBar && className)}>
      {menus.filter(Boolean).map((menu, i) => (
        <div key={i} className="flex h-full shrink-0 [&>nav]:h-full">
          {menu}
        </div>
      ))}
      {children}
    </div>
  );
  if (!topBar) return body;
  return (
    <div
      className={cn('flex flex-col overflow-hidden', className)}
      style={{ '--top-bar-height': '3.5rem' } as CSSProperties}
    >
      {topBar}
      {body}
    </div>
  );
}
