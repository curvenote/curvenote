// @curvenote-fork:myst-to-react
// MIT — https://github.com/jupyter-book/myst-theme (packages/myst-to-react)
// Baseline v1.3.1: https://github.com/jupyter-book/myst-theme/blob/50648023994c92ed8b660ef324c645be40213b40/packages/myst-to-react/src/components/HoverPopover.tsx

import React, { useState } from 'react';
import * as HoverCard from '@radix-ui/react-hover-card';
import classNames from 'classnames';

export function HoverPopover({
  children,
  openDelay = 400,
  card,
  side,
  arrowClass = 'fill-white',
}: {
  children: React.ReactNode;
  openDelay?: number;
  arrowClass?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  card: React.ReactNode | ((args: { load: boolean }) => React.ReactNode);
}) {
  const [load, setLoad] = useState(false);
  return (
    <HoverCard.Root openDelay={openDelay}>
      <HoverCard.Trigger asChild onMouseEnter={() => setLoad(true)}>
        {children}
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          className="exclude-from-outline hover-card-content"
          sideOffset={5}
          side={side}
        >
          {typeof card === 'function' ? load && card({ load }) : card}
          <HoverCard.Arrow className={arrowClass} />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

export function Tooltip({
  title,
  children,
  className,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <HoverPopover
      side="top"
      card={
        <div
          className={classNames(
            'p-1 text-xs text-white bg-blue-900 dark:bg-white dark:text-black',
            className,
          )}
        >
          {title}
        </div>
      }
      arrowClass="fill-blue-900 dark:fill-white"
    >
      {children}
    </HoverPopover>
  );
}
