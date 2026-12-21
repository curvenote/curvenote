import * as React from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent as LibraryDialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from '@curvenote/design/dialog';
import { cn } from '../../utils/cn.js';

/**
 * The design library's dialog: 384px wide by default; `variant="wide"` is the library's widest
 * dialog (512px), for a body with two columns or a table. A tall task that would scroll a lot is
 * a `Sheet`.
 *
 * The SCMS's one addition: a dialog never grows past the window. A long one scrolls inside,
 * footer included, so it still fits a 768px-tall window.
 */
function DialogContent({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof LibraryDialogContent> & {
  /** `wide` is the library's widest dialog, 512px. */
  variant?: 'default' | 'wide';
}) {
  return (
    <LibraryDialogContent
      className={cn(
        'max-h-[calc(100dvh-2rem)] overflow-y-auto',
        variant === 'wide' && 'sm:max-w-lg',
        className,
      )}
      {...props}
    />
  );
}

export type DialogContentProps = React.ComponentProps<typeof DialogContent>;

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
