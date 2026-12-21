import type { ReactNode } from 'react';
import { toast as libraryToast } from '@curvenote/design/sonner';

/**
 * The SCMS's toast helpers, kept for their many call sites. Each shows one of the library's
 * toasts (its `Toaster` draws the type's icon and color), so `ui.Toaster` must be mounted.
 */
interface ToastOptions {
  description?: string;
  action?: {
    label: string;
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  };
  cancel?: {
    label: string;
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  };
  duration?: number;
}

function libraryOptions(options?: ToastOptions) {
  if (!options) return undefined;
  const { description, action, cancel, duration } = options;
  return {
    description,
    duration,
    action,
    cancel: cancel ? { label: cancel.label, onClick: cancel.onClick ?? (() => {}) } : undefined,
  };
}

export function toast(message: ReactNode, options?: ToastOptions) {
  return libraryToast(message, libraryOptions(options));
}

export function toastSuccess(message: ReactNode, options?: ToastOptions) {
  return libraryToast.success(message, libraryOptions(options));
}

export function toastError(message: ReactNode, options?: ToastOptions) {
  return libraryToast.error(message, libraryOptions(options));
}

export function toastWarning(message: ReactNode, options?: ToastOptions) {
  return libraryToast.warning(message, libraryOptions(options));
}

export function toastInfo(message: ReactNode, options?: ToastOptions) {
  return libraryToast.info(message, libraryOptions(options));
}

export const dismissToast = libraryToast.dismiss;
export const dismissAllToasts = () => libraryToast.dismiss();
