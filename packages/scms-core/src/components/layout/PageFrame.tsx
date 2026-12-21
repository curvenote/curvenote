import { forwardRef } from 'react';
import { useLocation } from 'react-router';
import { Crumbs } from './Crumbs.js';
import { PageBar } from './PageBar.js';
import { cn } from '../../utils/index.js';
import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';
import { sectionCrumb } from './sectionCrumb.js';
import { FrameHeader } from '../FrameHeader.js';
import { ConfigurableBreadcrumb, type BreadcrumbItemConfig } from '../ui/ConfigurableBreadcrumb.js';

/** The page's sides, shared by the sticky bar and what's under it so they line up. */
const PAD = 'px-4 xl:px-10 2xl:px-16';
/** Every page's content stops at the same right edge, unless it is `wide`. */
const CONTENT_WIDTH = 'max-w-6xl';

interface PageFrameProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  description?: React.ReactNode;
  header?: React.ReactNode;
  className?: string;
  containerClassName?: string;
  hasSecondaryNav?: boolean;
  /** Lets the content run the full width of the frame (dashboards, wide tables, side panels). */
  wide?: boolean;
  breadcrumbs?: BreadcrumbItemConfig[];
  children: React.ReactNode;
}

export const PageFrame = forwardRef<HTMLDivElement, PageFrameProps>(function (
  {
    title: propTitle,
    subtitle: propSubtitle,
    description: propDescription,
    header: propHeader,
    children,
    className: propClassName,
    containerClassName: propContainerClassName,
    hasSecondaryNav: propHasSecondaryNav = true,
    wide = false,
    breadcrumbs: propBreadcrumbs,
  },
  ref,
) {
  const finalTitle = propTitle;
  const finalSubtitle = propSubtitle;
  const finalDescription = propDescription;
  const finalHeader = propHeader;
  const finalClassName = propClassName;
  const finalContainerClassName = propContainerClassName;
  const finalHasSecondaryNav = propHasSecondaryNav ?? true;
  const finalBreadcrumbs = propBreadcrumbs;
  const { navigation } = useDeploymentConfig();
  const { pathname } = useLocation();
  const section =
    typeof finalTitle === 'string'
      ? sectionCrumb(navigation.items, pathname, finalTitle)
      : undefined;

  // Breadcrumbs that only link fold when long; one that acts (`onBack`) needs the configurable ones.
  const crumbs =
    finalBreadcrumbs && finalBreadcrumbs.length > 0 ? (
      finalBreadcrumbs.some((b) => b.onBack) ? (
        <ConfigurableBreadcrumb items={finalBreadcrumbs} />
      ) : (
        <Crumbs items={finalBreadcrumbs.map(({ label, href }) => ({ label, to: href }))} />
      )
    ) : typeof finalTitle === 'string' ? (
      // No breadcrumbs: the bar carries the page's title from the start, after the main
      // menu's item the page sits under (or the dashboard).
      <Crumbs items={section ? [section, { label: finalTitle }] : [{ label: finalTitle }]} />
    ) : null;
  const titleInCrumbs = !finalBreadcrumbs?.length && typeof finalTitle === 'string';

  return (
    <div
      ref={ref}
      data-name="page-frame"
      className={cn(
        'relative w-full',
        {
          'max-w-[1400px]': finalHasSecondaryNav,
          'max-w-[1680px]': !finalHasSecondaryNav,
        },
        finalClassName,
      )}
    >
      {/* Sticks to the top as the window scrolls; the page's title joins it once out of sight. */}
      <PageBar
        innerClassName={PAD}
        titleClassName="text-base font-normal"
        followTitle={!titleInCrumbs}
        // The same as the page behind it (the body's), so the bar reads as part of it.
        className="bg-background"
      >
        {crumbs ?? <div className="h-5" />}
      </PageBar>
      <div className={cn(PAD, 'pt-6 pb-16 xl:pt-8')}>
        <div className={cn(!wide && CONTENT_WIDTH)}>
          {(finalHeader || finalTitle || finalSubtitle || finalDescription) && (
            <div className="mb-12">
              {finalHeader || (
                <FrameHeader
                  title={finalTitle}
                  subtitle={finalSubtitle}
                  description={finalDescription}
                />
              )}
            </div>
          )}
          <div className={cn('space-y-12', finalContainerClassName)}>{children}</div>
        </div>
      </div>
    </div>
  );
});
