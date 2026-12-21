import * as React from 'react';
import { SheetContent as LibrarySheetContent } from '@curvenote/design/sheet';
import { cn } from '../../utils/cn.js';

export {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@curvenote/design/sheet';

/**
 * The design library's sheet: a panel beside the page, for a task too long or too wide for a
 * dialog. It is 384px wide by default; the SCMS's wide tasks pass `className="sm:max-w-2xl"`
 * (672px), the width their dialog had.
 *
 * The SCMS's changes: its header, `SheetBody` and footer sit flush, so only the body scrolls
 * between them, and on a phone it takes the full width.
 */
function SheetContent({ className, ...props }: React.ComponentProps<typeof LibrarySheetContent>) {
  return <LibrarySheetContent className={cn('w-full gap-0', className)} {...props} />;
}

/** A sheet's body: padded like its header and footer, and the part that scrolls. */
function SheetBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-body"
      className={cn('min-h-0 flex-1 overflow-y-auto px-4 pb-4', className)}
      {...props}
    />
  );
}

/** A sheet's footer that reads like a dialog's: the gray band, the actions in a row. */
function SheetActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        'bg-muted/50 flex flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  );
}

export { SheetActions, SheetBody, SheetContent };
