import * as React from 'react';
import { ToggleGroup as LibraryToggleGroup, ToggleGroupItem } from '@curvenote/design/toggle-group';

/** The library's toggle group, with its items joined (no spacing) as SCMS screens expect. */
function ToggleGroup({ spacing = 0, ...props }: React.ComponentProps<typeof LibraryToggleGroup>) {
  return <LibraryToggleGroup spacing={spacing} {...props} />;
}

export { ToggleGroup, ToggleGroupItem };
