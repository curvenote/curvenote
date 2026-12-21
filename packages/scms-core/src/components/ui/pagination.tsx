import * as React from 'react';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious as LibraryPaginationPrevious,
} from '@curvenote/design/pagination';

/** The library's previous-page link, labeled "Prev" as in the rest of the SCMS. */
function PaginationPrevious({
  text = 'Prev',
  ...props
}: React.ComponentProps<typeof LibraryPaginationPrevious>) {
  return <LibraryPaginationPrevious text={text} {...props} />;
}

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
};
