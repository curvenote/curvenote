import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ComponentType,
  type ReactNode,
} from 'react';
import { useShowTips, useSideNav } from '@curvenote/app-shell';
import { cn } from '../../utils/index.js';
import { SimpleTooltip } from '../ui/tooltip.js';

type NavRowProps = ComponentPropsWithoutRef<'button'> & {
  icon: ComponentType<{ className?: string }>;
  label: string;
  /** Under the label, smaller: the signed-in user's email, say. */
  detail?: string;
};

/**
 * A button that sits in a side menu like one of its items: an icon and a label, or just the
 * icon while the menu is folded to a rail (wrap it in a {@link NavRowTip} for the label then).
 */
export const NavRow = forwardRef<HTMLButtonElement, NavRowProps>(function NavRowButton(
  { icon: Icon, label, detail, className, ...props },
  ref,
) {
  const { folded } = useSideNav();
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 border-l-[3px] border-transparent text-left text-sm text-muted-foreground hover:bg-muted/70 hover:text-foreground',
        folded ? 'h-9 justify-center' : 'min-h-9 py-1 pr-3 pl-[0.8rem]',
        className,
      )}
      {...props}
    >
      <Icon className="size-4 shrink-0" />
      {!folded && (
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate">{label}</span>
          {detail && <span className="block truncate text-xs">{detail}</span>}
        </span>
      )}
    </button>
  );
});

/** The label of a {@link NavRow} as a tooltip, while the menu is folded to icons (not on a phone or tablet). */
export function NavRowTip({ label, children }: { label: string; children: ReactNode }) {
  const { folded } = useSideNav();
  const show = useShowTips();
  if (!folded || !show) return <>{children}</>;
  return (
    <SimpleTooltip title={label} side="right" delayDuration={300}>
      {children}
    </SimpleTooltip>
  );
}
