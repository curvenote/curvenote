import * as React from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@curvenote/design/dropdown-menu';

import { cn } from '../../utils/cn.js';

/** The library's dropdown menu, under the names SCMS screens use. */
export const Menu = DropdownMenu;
export const MenuTrigger = DropdownMenuTrigger;

/**
 * Menus open at 10rem wide unless a screen sets a width: the library's default is the trigger's
 * width, which for the usual icon button is narrower than any item.
 */
export function MenuContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return <DropdownMenuContent className={cn('w-40', className)} {...props} />;
}

export const MenuItem = DropdownMenuItem;
export const MenuSeparator = DropdownMenuSeparator;
export const MenuLabel = DropdownMenuLabel;
