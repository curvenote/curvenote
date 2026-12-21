import { cn } from '@curvenote/scms-core';

/**
 * Core's own colors, light and dark, as classes: the page doesn't follow the deployment's
 * theme, so it looks the same on every deployment.
 */
export const CORE = {
  page: cn('bg-white text-[#17141a] dark:bg-[#111013] dark:text-[#f3f1f4]'),
  muted: cn('text-[#625e68] dark:text-[#a29fa8]'),
  line: cn('border-[#e4e1e6] dark:border-[#2c2a31]'),
  card: cn('bg-white dark:bg-[#19181c]'),
  field: cn('bg-white dark:bg-[#121114]'),
  strong: cn('border-[#17141a] dark:border-[#f3f1f4]'),
  poweredBy: cn('text-[#5d5864] dark:text-[#b9b5bf]'),
  poweredByMark: cn('text-[#2b1c31] dark:text-white'),
  /** A dialog over the page (the email code): the page's colors, and black and white for its buttons and links. */
  dialog: cn(
    'bg-white text-[#17141a] [--primary:#17141a] [--primary-foreground:#ffffff] [--primary-hover:#3a3540] [--link:#17141a] [--ring:#17141a] [--selection:#17141a] [--foreground:#17141a] [--muted-foreground:#625e68] [--border:#e4e1e6] [--input:#e4e1e6]',
    'dark:bg-[#111013] dark:text-[#f3f1f4] dark:[--primary:#f3f1f4] dark:[--primary-foreground:#111013] dark:[--primary-hover:#d4d1d8] dark:[--link:#f3f1f4] dark:[--ring:#f3f1f4] dark:[--selection:#f3f1f4] dark:[--foreground:#f3f1f4] dark:[--muted-foreground:#a29fa8] dark:[--border:#2c2a31] dark:[--input:#2c2a31]',
  ),
};
