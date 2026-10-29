import { useId } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { cn } from '../../../../utils/cn.js';
import { Label } from '../../label.js';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
} from '../../pagination.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../select.js';
import type { ListingPaging } from './listingUrlParams.js';

type ListingPaginationProps = {
  page: number;
  perPage: number;
  total: number;
  paging: ListingPaging;
  className?: string;
};

/**
 * Build a page-change URL that preserves every other listing param (search
 * query, filters, sort, ...). Cloning `current` is what keeps the user on the
 * same filtered view when paginating — building from `new URLSearchParams()`
 * would silently drop them.
 */
function pageHref(current: URLSearchParams, page: number, perPage: number, defaultPerPage: number) {
  const params = new URLSearchParams(current);
  if (page > 1) {
    params.set('page', page.toString());
  } else {
    params.delete('page');
  }
  if (perPage !== defaultPerPage) {
    params.set('perPage', perPage.toString());
  } else {
    params.delete('perPage');
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

function pageForPerPageChange(
  currentPage: number,
  currentPerPage: number,
  newPerPage: number,
  total: number,
): number {
  const currentTotalPages = Math.max(1, Math.ceil(total / currentPerPage));
  const safeCurrentPage = Math.min(currentPage, currentTotalPages);
  const firstItemIndex = (safeCurrentPage - 1) * currentPerPage;
  const newTotalPages = Math.max(1, Math.ceil(total / newPerPage));
  const newPage = Math.floor(firstItemIndex / newPerPage) + 1;
  return Math.min(Math.max(1, newPage), newTotalPages);
}

function buildPageItems(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items: Array<number | 'ellipsis'> = [1];

  if (currentPage > 3) {
    items.push('ellipsis');
  }

  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  for (let page = start; page <= end; page += 1) {
    items.push(page);
  }

  if (currentPage < totalPages - 2) {
    items.push('ellipsis');
  }

  items.push(totalPages);
  return items;
}

function formatEntryRange(safePage: number, perPage: number, total: number): string {
  if (total === 0) {
    return 'Showing 0 of 0 entries';
  }

  const start = (safePage - 1) * perPage + 1;
  const end = Math.min(safePage * perPage, total);
  return `Showing ${start} - ${end} of ${total} entries`;
}

type ItemsPerPageSelectProps = {
  page: number;
  perPage: number;
  total: number;
  paging: ListingPaging;
};

function ItemsPerPageSelect({ page, perPage, total, paging }: ItemsPerPageSelectProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectId = useId();

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={selectId} className="text-sm font-normal whitespace-nowrap">
        Show
      </Label>
      <Select
        value={String(perPage)}
        onValueChange={(value) => {
          const newPerPage = Number(value);
          const newPage = pageForPerPageChange(page, perPage, newPerPage, total);
          navigate(pageHref(searchParams, newPage, newPerPage, paging.defaultPerPage) || '.', {
            preventScrollReset: true,
          });
        }}
      >
        <SelectTrigger
          id={selectId}
          size="sm"
          className="h-8 min-w-[4.75rem] text-xs text-foreground"
        >
          <SelectValue placeholder={String(perPage)}>{perPage}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {paging.options.map((option) => (
            <SelectItem key={option} value={option.toString()}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ListingPagination({
  page,
  perPage,
  total,
  paging,
  className,
}: ListingPaginationProps) {
  const [searchParams] = useSearchParams();
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const pageItems = buildPageItems(safePage, totalPages);
  const showPageControls = totalPages > 1;

  return (
    <div
      className={cn(
        'flex w-full items-center gap-4',
        showPageControls ? 'xl:grid xl:grid-cols-[1fr_auto_1fr] xl:gap-4' : 'justify-between',
        className,
      )}
    >
      <div className="shrink-0 xl:justify-self-start">
        <ItemsPerPageSelect page={page} perPage={perPage} total={total} paging={paging} />
      </div>

      {showPageControls ? (
        <Pagination className="mx-0 ml-auto w-auto xl:col-start-2 xl:row-start-1 xl:ml-0 xl:justify-self-center">
          <PaginationContent>
            <PaginationItem>
              {safePage > 1 ? (
                <PaginationLink asChild size="icon" aria-label="Go to previous page">
                  <Link
                    to={pageHref(searchParams, safePage - 1, perPage, paging.defaultPerPage)}
                    preventScrollReset
                  >
                    <ChevronLeft />
                  </Link>
                </PaginationLink>
              ) : (
                <PaginationLink
                  size="icon"
                  className="pointer-events-none opacity-50"
                  aria-label="Go to previous page"
                  aria-disabled
                  tabIndex={-1}
                >
                  <ChevronLeft />
                </PaginationLink>
              )}
            </PaginationItem>

            {pageItems.map((item, index) =>
              item === 'ellipsis' ? (
                <PaginationItem key={`ellipsis-${index}`}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={item}>
                  <PaginationLink asChild isActive={item === safePage}>
                    <Link
                      to={pageHref(searchParams, item, perPage, paging.defaultPerPage)}
                      preventScrollReset
                    >
                      {item}
                    </Link>
                  </PaginationLink>
                </PaginationItem>
              ),
            )}

            <PaginationItem>
              {safePage < totalPages ? (
                <PaginationLink asChild size="icon" aria-label="Go to next page">
                  <Link
                    to={pageHref(searchParams, safePage + 1, perPage, paging.defaultPerPage)}
                    preventScrollReset
                  >
                    <ChevronRight />
                  </Link>
                </PaginationLink>
              ) : (
                <PaginationLink
                  size="icon"
                  className="pointer-events-none opacity-50"
                  aria-label="Go to next page"
                  aria-disabled
                  tabIndex={-1}
                >
                  <ChevronRight />
                </PaginationLink>
              )}
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}

      <p
        className={cn(
          'text-xs whitespace-nowrap text-muted-foreground',
          showPageControls
            ? 'hidden justify-self-end xl:col-start-3 xl:row-start-1 xl:block'
            : 'shrink-0',
        )}
      >
        {formatEntryRange(safePage, perPage, total)}
      </p>
    </div>
  );
}
