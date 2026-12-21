import type { ComponentType, SVGProps } from 'react';
import { Tag } from 'lucide-react';
import { Badge } from '@curvenote/design/badge';
import type { BadgeLook } from './StatusBadge.js';
import { cn } from '../../utils/cn.js';

export type VersionTagBadgeEmphasis = 'outline' | 'solid' | 'latest' | 'previous' | 'on-primary';

type VersionTagBadgeIcon = ComponentType<SVGProps<SVGSVGElement>>;

export type VersionTagBadgeProps = {
  tag: string;
  /** Tooltip text; defaults to `titlePrefix: tag` or the tag value. */
  title?: string;
  titlePrefix?: string;
  /** Hide the leading icon. */
  hideIcon?: boolean;
  /** Override the leading icon (defaults to `Tag`). */
  icon?: VersionTagBadgeIcon;
  /** Suppress the native title tooltip (use when wrapped in a popover/hover card). */
  disableTooltip?: boolean;
  /**
   * `outline` for listings and timelines; `solid`, `latest` and `previous` fill the badge for
   * version emphasis; `on-primary` sits on a primary button in its foreground color.
   */
  emphasis?: VersionTagBadgeEmphasis;
  /** Tighter sizing for dense timeline rows (e.g. work timeline hover popover). */
  compact?: boolean;
  className?: string;
};

const EMPHASIS_VARIANT: Record<VersionTagBadgeEmphasis, BadgeLook['variant']> = {
  outline: 'outline',
  solid: 'default',
  latest: 'green',
  previous: 'grey',
  'on-primary': 'outline',
};

function versionTagTitle(tag: string, title?: string, titlePrefix?: string) {
  if (title) return title;
  if (titlePrefix) return `${titlePrefix}: ${tag}`;
  return tag;
}

/**
 * Single work/submission version tag — leading icon plus tag label.
 * Used on listing rows and as the building block for {@link TagChips}.
 */
export function VersionTagBadge({
  tag,
  title,
  titlePrefix,
  hideIcon = false,
  icon: Icon = Tag,
  disableTooltip = false,
  emphasis = 'outline',
  compact = false,
  className,
}: VersionTagBadgeProps) {
  const label = disableTooltip ? undefined : versionTagTitle(tag, title, titlePrefix);

  return (
    <Badge
      variant={EMPHASIS_VARIANT[emphasis]}
      className={cn(
        'font-normal font-mono leading-none',
        compact ? 'h-[20px] gap-0.5 px-1 py-1' : 'px-1 py-1',
        emphasis === 'on-primary' &&
          'border-primary-foreground/80 bg-transparent text-primary-foreground',
        className,
      )}
      title={label}
    >
      {!hideIcon ? <Icon className={cn(compact ? 'size-[11px]' : 'size-3')} aria-hidden /> : null}
      {tag}
    </Badge>
  );
}
