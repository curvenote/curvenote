import { useRouteLoaderData } from 'react-router';
import { useMenuCrumb } from '@curvenote/scms-core';
import type { loader as workLayoutLoader } from './route';

/**
 * Breadcrumbs for a page of a work: the works menu item, the work, then `page`. A long title is
 * cut short by the breadcrumbs themselves (the whole of it on hover).
 */
export function useWorkCrumbs(page: string) {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const works = useMenuCrumb('works', { label: 'Works', href: '/app/works' });
  const work = layout?.work;
  return [
    works,
    ...(work ? [{ label: work.title || 'Untitled work', href: `/app/works/${work.id}` }] : []),
    { label: page, isCurrentPage: true },
  ];
}
