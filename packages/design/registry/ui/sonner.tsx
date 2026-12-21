import * as React from 'react';
import { Toaster as Sonner, toast, type ExternalToast, type ToasterProps } from 'sonner';

import { CircleCheckIcon, InfoIcon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';

import { cn } from '../../lib/utils.js';
import { Spinner } from './spinner.js';

// Curvenote: the theme is a prop (default "system") rather than read from next-themes, so the
// package works in any app; a loading toast shows the library's spinner (a theme's, with SpinnerProvider); and `ToastSpecimen`
// shows a toast in place. A fresh `pull -- sonner` brings next-themes back.
const Toaster = ({ theme = 'system', style, ...props }: ToasterProps) => {
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Spinner tone="current" className="size-4" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          ...style,
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
        },
      }}
      {...props}
    />
  );
};

type ToastType = 'default' | 'success' | 'info' | 'warning' | 'error' | 'loading';

/**
 * One toast, shown where it's placed rather than at the screen's edge, and staying: for docs,
 * demos and design reviews, where a toast should be seen without making one. It's a real
 * toast, in a toaster of its own.
 */
function ToastSpecimen({
  type = 'default',
  title,
  description,
  action,
  theme,
  className,
}: {
  type?: ToastType;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: ExternalToast['action'];
  theme?: ToasterProps['theme'];
  className?: string;
}) {
  const id = `specimen-${React.useId()}`;
  const box = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(64);

  React.useEffect(() => {
    const options: ExternalToast = {
      description,
      action,
      toasterId: id,
      duration: Infinity,
      dismissible: false,
    };
    const show = type === 'default' ? toast : toast[type];
    const toastId = show(title, options);
    return () => {
      toast.dismiss(toastId);
    };
  }, [id, type, title, description, action]);

  // The toaster lays its toast out absolutely, so the box takes the toast's height.
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const t = el.querySelector<HTMLElement>('[data-sonner-toast]');
      if (t) setHeight(t.offsetHeight);
    });
    const watch = new MutationObserver(() => {
      const t = el.querySelector<HTMLElement>('[data-sonner-toast]');
      if (t) observer.observe(t);
    });
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      watch.disconnect();
    };
  }, []);

  return (
    <div
      ref={box}
      data-slot="toast-specimen"
      className={cn('relative w-full max-w-[356px]', className)}
      style={{ height }}
    >
      <Toaster
        id={id}
        theme={theme}
        position="top-left"
        offset={0}
        mobileOffset={0}
        className="toaster group cn-toaster-specimen"
        style={{ '--width': '100%' } as React.CSSProperties}
      />
    </div>
  );
}

export { Toaster, ToastSpecimen };
export { toast } from 'sonner';
