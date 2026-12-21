import * as React from 'react';
import { CardTitle as LibraryCardTitle } from '@curvenote/design/card';

export {
  Card,
  CardHeader,
  CardFooter,
  CardAction,
  CardDescription,
  CardContent,
} from '@curvenote/design/card';

/** The library's card title, still announced as a level-3 heading as the SCMS's `h3` was. */
function CardTitle(props: React.ComponentProps<typeof LibraryCardTitle>) {
  return <LibraryCardTitle role="heading" aria-level={3} {...props} />;
}

export { CardTitle };
