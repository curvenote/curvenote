import type * as React from 'react';
import { SelectContent as LibrarySelectContent } from '@curvenote/design/select';

export {
  Select,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@curvenote/design/select';

/** The library's select menu, opening below its trigger as the SCMS's always has. */
function SelectContent({
  position = 'popper',
  ...props
}: React.ComponentProps<typeof LibrarySelectContent>) {
  return <LibrarySelectContent position={position} {...props} />;
}

export { SelectContent };
