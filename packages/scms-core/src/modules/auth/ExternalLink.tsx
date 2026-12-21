import { cn } from '../../utils/cn.js';

type ExternalLinkProps = {
  href: string;
  children: React.ReactNode;
  className?: string;
};

export function ExternalLink({ href, children, className }: ExternalLinkProps) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cn('underline', className)}>
      {children}
    </a>
  );
}
