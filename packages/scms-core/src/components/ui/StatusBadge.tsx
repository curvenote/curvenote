import type * as React from 'react';
import { Slot } from 'radix-ui';
import type { LucideIcon } from 'lucide-react';
import {
  Ban,
  BadgeCheck,
  Circle,
  CircleCheck,
  CircleX,
  Clock,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  LoaderCircle,
  PencilLine,
  Send,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { Badge } from '@curvenote/design/badge';
import { cn } from '../../utils/cn.js';

type BadgeProps = React.ComponentProps<typeof Badge>;

type BadgeVariant = NonNullable<BadgeProps['variant']>;

/** How a badge shows a status: the library badge's color and the icon before the label. */
export type BadgeLook = { variant: BadgeVariant; icon: LucideIcon };

/**
 * The library's status looks: Published is the one solid badge, and a status without a look of
 * its own takes a color no other status has, or
 * shares its neighbor's in the flow. APPROVED and UNPUBLISHING are no longer in any workflow.
 */
export const SUBMISSION_STATUS_LOOKS: Record<string, BadgeLook> = {
  DRAFT: { variant: 'outline', icon: PencilLine },
  INCOMPLETE: { variant: 'orange', icon: LoaderCircle },
  PENDING: { variant: 'yellow', icon: Clock },
  IN_REVIEW: { variant: 'blue', icon: Eye },
  APPROVED: { variant: 'purple', icon: BadgeCheck },
  PUBLISHING: { variant: 'teal', icon: Send },
  PUBLISHED: { variant: 'default', icon: Globe },
  UNPUBLISHING: { variant: 'grey', icon: EyeOff },
  UNPUBLISHED: { variant: 'grey', icon: EyeOff },
  REJECTED: { variant: 'red', icon: CircleX },
  RETRACTED: { variant: 'pink', icon: Undo2 },
  WITHDRAWN: { variant: 'grey', icon: Ban },
};

/** A submission status's look; a workflow's own states fall back to their tags. */
export function submissionStatusLook(status?: string | null, tags?: string[]): BadgeLook {
  const known = status ? SUBMISSION_STATUS_LOOKS[status.toUpperCase()] : undefined;
  if (known) {
    return known;
  }
  if (tags?.includes('error')) {
    return { variant: 'red', icon: CircleX };
  }
  if (tags?.includes('warning')) {
    return { variant: 'orange', icon: TriangleAlert };
  }
  if (tags?.includes('end')) {
    return { variant: 'green', icon: CircleCheck };
  }
  return { variant: 'outline', icon: Circle };
}

type StatusBadgeProps = Omit<BadgeProps, 'variant'> & { look: BadgeLook };

/** A library badge in a status's color, with its icon before the label. */
export function StatusBadge({ look, asChild, children, ...props }: StatusBadgeProps) {
  const Icon = look.icon;
  const icon = <Icon data-icon="inline-start" aria-hidden />;
  return (
    <Badge variant={look.variant} asChild={asChild} {...props}>
      {icon}
      {asChild ? <Slot.Slottable>{children}</Slot.Slottable> : children}
    </Badge>
  );
}

/** A submission's status in its own color and icon, labeled with the workflow's name for it. */
export function SubmissionStatusBadge({
  status,
  tags,
  label,
  children,
  ...props
}: Omit<StatusBadgeProps, 'look'> & {
  status?: string | null;
  tags?: string[];
  label?: React.ReactNode;
}) {
  return (
    <StatusBadge look={submissionStatusLook(status, tags)} {...props}>
      {children ?? label ?? status}
    </StatusBadge>
  );
}

/** A badge color as text: a status's icon where it stands without its badge. */
const BADGE_TONE: Record<BadgeVariant, string> = {
  default: cn('text-primary'),
  secondary: cn('text-muted-foreground'),
  destructive: cn('text-destructive'),
  outline: cn('text-muted-foreground'),
  ghost: cn('text-muted-foreground'),
  link: cn('text-link'),
  green: cn('text-success'),
  teal: cn('text-teal'),
  blue: cn('text-info'),
  purple: cn('text-purple'),
  pink: cn('text-pink'),
  red: cn('text-destructive'),
  orange: cn('text-warning'),
  yellow: cn('text-yellow'),
  grey: cn('text-muted-foreground'),
};

/** A version's mark: Lucide's git branch in its status's color. */
export function SubmissionVersionMark({
  status,
  tags,
  className,
}: {
  status?: string | null;
  tags?: string[];
  className?: string;
}) {
  const { variant } = submissionStatusLook(status, tags);
  return (
    <GitBranch className={cn('size-4 shrink-0', BADGE_TONE[variant], className)} aria-hidden />
  );
}
