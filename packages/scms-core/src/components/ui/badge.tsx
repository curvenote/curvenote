import type * as React from 'react';
import { Badge as DesignBadge, badgeVariants } from '@curvenote/design/badge';

type DesignBadgeProps = React.ComponentProps<typeof DesignBadge>;

/** The library's badge styles: `outline`, `green`, `orange`, `blue` and the rest. */
type BadgeVariant = NonNullable<DesignBadgeProps['variant']>;

/**
 * @deprecated The old Badge's variants and sizes, kept for extensions that still use them.
 * They, `size` and `BadgeSize` will be removed in a later release.
 */
const LEGACY_VARIANTS = {
  warning: 'orange',
  success: 'green',
  neutral: 'secondary',
  primary: 'blue',
  'outline-muted': 'outline',
  'mono-light': 'ghost',
  'mono-dark': 'default',
} as const satisfies Record<string, BadgeVariant>;

type LegacyBadgeVariant = keyof typeof LEGACY_VARIANTS;

/** @deprecated The design library's Badge has one size. */
type BadgeSize = 'xs' | 'sm' | 'default' | 'lg' | null | undefined;

type BadgeProps = Omit<DesignBadgeProps, 'variant'> & {
  variant?: BadgeVariant | LegacyBadgeVariant | null;
  /** @deprecated Ignored: the design library's Badge has one size. */
  size?: BadgeSize | string;
};

function isLegacyVariant(variant: unknown): variant is LegacyBadgeVariant {
  return typeof variant === 'string' && variant in LEGACY_VARIANTS;
}

function Badge({ variant, size, ...props }: BadgeProps) {
  void size;
  return (
    <DesignBadge
      variant={isLegacyVariant(variant) ? LEGACY_VARIANTS[variant] : variant}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
export type { BadgeProps, BadgeSize, BadgeVariant };
