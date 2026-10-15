import { cn } from '../utils/cn.js';
import { siteInitials } from '../utils/siteInitials.js';
import { SiteLogo } from './SiteLogo.js';

type SiteMarkProps = {
  title: string;
  logo?: string;
  logo_dark?: string;
  className?: string;
};

export function SiteMark({ title, logo, logo_dark, className }: SiteMarkProps) {
  if (logo) {
    return (
      <SiteLogo
        className={cn('object-contain shrink-0', className)}
        alt=""
        logo={logo}
        logo_dark={logo_dark}
      />
    );
  }
  // Without a light logo, light mode falls back to the initials and only dark mode shows the dark logo.
  return (
    <>
      {logo_dark && (
        <img
          src={logo_dark}
          alt=""
          className={cn('object-contain shrink-0 hidden dark:block', className)}
        />
      )}
      <span
        className={cn(
          'flex justify-center items-center text-xs font-medium rounded shrink-0 bg-muted text-muted-foreground',
          className,
          logo_dark && 'dark:hidden',
        )}
        aria-hidden
      >
        {siteInitials(title)}
      </span>
    </>
  );
}
