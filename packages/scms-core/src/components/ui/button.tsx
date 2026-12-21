import type * as React from 'react';
import { Button as DesignButton, buttonVariants } from '@curvenote/design/button';

type DesignButtonProps = React.ComponentProps<typeof DesignButton>;

/**
 * @deprecated `action` and `tiny` are the old Button's names, kept for extensions
 * that still use them; they will be removed in a later release.
 */
type LegacyVariant = 'action';
type LegacySize = 'tiny';

/**
 * The design library's Button. Busy buttons are a disabled Button with a Spinner inside:
 * `<Button disabled={busy}>{busy && <Spinner data-icon="inline-start" />}Save</Button>`.
 */
export type ButtonProps = Omit<DesignButtonProps, 'variant' | 'size'> & {
  variant?: DesignButtonProps['variant'] | LegacyVariant;
  size?: DesignButtonProps['size'] | LegacySize;
};

export function Button({ variant, size, ...props }: ButtonProps) {
  return (
    <DesignButton
      variant={variant === 'action' ? 'outline' : variant}
      size={size === 'tiny' ? 'xs' : size}
      {...props}
    />
  );
}

export { buttonVariants };
