import { useId } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useListingNavigationPending, useListingSearchParams } from './useListingSearchParams.js';
import { cn } from '../../../../utils/cn.js';
import { Label } from '@curvenote/design/label';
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
  /** What's counted: "Showing 1 to 20 of 54 works". */
  noun?: string;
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

/**
 * The page and rows per page the URL asks for, which is where the listing is going while its loader
 * runs; the loader's values when the URL has none that is valid. Only used while pending.
 */
function urlPaging(
  searchParams: URLSearchParams,
  page: number,
  perPage: number,
  paging: ListingPaging,
): { page: number; perPage: number } {
  const perPageParam = Number(searchParams.get('perPage'));
  const pageParam = Number(searchParams.get('page'));
  return {
    perPage: !searchParams.has('perPage')
      ? paging.defaultPerPage
      : paging.options.includes(perPageParam)
        ? perPageParam
        : perPage,
    page: !searchParams.has('page')
      ? 1
      : Number.isInteger(pageParam) && pageParam >= 1
        ? pageParam
        : page,
  };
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

function formatEntryRange(
  safePage: number,
  perPage: number,
  total: number,
  noun = 'entries',
): string {
  if (total === 0) {
    return `Showing 0 of 0 ${noun}`;
  }

  const start = (safePage - 1) * perPage + 1;
  const end = Math.min(safePage * perPage, total);
  return `Showing ${start} to ${end} of ${total} ${noun}`;
}

type ItemsPerPageSelectProps = {
  page: number;
  perPage: number;
  total: number;
  paging: ListingPaging;
};

function ItemsPerPageSelect({ page, perPage, total, paging }: ItemsPerPageSelectProps) {
  const navigate = useNavigate();
  const [searchParams] = useListingSearchParams();
  const selectId = useId();

  return (
    <div className="flex items-center gap-2">
      <Label
        htmlFor={selectId}
        className="text-sm font-normal whitespace-nowrap text-muted-foreground"
      >
        Rows per page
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
        <SelectTrigger id={selectId} size="sm" className="w-18">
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
  page: loadedPage,
  perPage: loadedPerPage,
  total,
  paging,
  noun,
  className,
}: ListingPaginationProps) {
  const [searchParams] = useListingSearchParams();
  const pending = useListingNavigationPending();
  const { page, perPage } = pending
    ? urlPaging(searchParams, loadedPage, loadedPerPage, paging)
    : { page: loadedPage, perPage: loadedPerPage };
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const pageItems = buildPageItems(safePage, totalPages);
  const href = (target: number) => pageHref(searchParams, target, perPage, paging.defaultPerPage);

  return (
    <div className={cn('flex w-full flex-wrap items-center gap-4 text-sm', className)}>
      <p className="text-muted-foreground whitespace-nowrap">
        {formatEntryRange(
          Math.min(loadedPage, Math.max(1, Math.ceil(total / loadedPerPage))),
          loadedPerPage,
          total,
          noun,
        )}
      </p>
      <div className="ms-auto">
        <ItemsPerPageSelect page={page} perPage={perPage} total={total} paging={paging} />
      </div>
      {totalPages > 1 ? (
        <Pagination className="mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              <StepLink to={safePage > 1 ? href(safePage - 1) : undefined} direction="previous" />
            </PaginationItem>
            {pageItems.map((item, index) =>
              item === 'ellipsis' ? (
                <PaginationItem key={`ellipsis-${index}`}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={item}>
                  <PaginationLink asChild isActive={item === safePage}>
                    <Link to={href(item)} preventScrollReset>
                      {item}
                    </Link>
                  </PaginationLink>
                </PaginationItem>
              ),
            )}
            <PaginationItem>
              <StepLink
                to={safePage < totalPages ? href(safePage + 1) : undefined}
                direction="next"
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}
    </div>
  );
}

/** Prev or Next, as the library draws them; dimmed and inert with nowhere to go. */
function StepLink({ to, direction }: { to?: string; direction: 'previous' | 'next' }) {
  const previous = direction === 'previous';
  const content = previous ? (
    <>
      <ChevronLeft data-icon="inline-start" />
      <span className="hidden sm:block">Prev</span>
    </>
  ) : (
    <>
      <span className="hidden sm:block">Next</span>
      <ChevronRight data-icon="inline-end" />
    </>
  );
  const label = previous ? 'Go to previous page' : 'Go to next page';
  const className = previous ? 'pl-1.5!' : 'pr-1.5!';
  if (!to) {
    return (
      <PaginationLink
        size="default"
        aria-label={label}
        aria-disabled
        tabIndex={-1}
        className={cn(className, 'pointer-events-none opacity-50')}
      >
        {content}
      </PaginationLink>
    );
  }
  return (
    <PaginationLink asChild size="default" aria-label={label} className={className}>
      <Link to={to} preventScrollReset>
        {content}
      </Link>
    </PaginationLink>
  );
}
