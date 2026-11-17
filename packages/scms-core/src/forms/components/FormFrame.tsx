import type { ReactNode } from 'react';
import { cn } from '../../utils/index.js';

type FormFrameProps = {
  title: string;
  titleHidden?: boolean;
  wide?: boolean;
  children: ReactNode;
  footer: ReactNode;
};

export function FormFrame({ title, titleHidden, wide, children, footer }: FormFrameProps) {
  return (
    <section className={cn('flex flex-col max-w-[720px]', wide && 'max-w-[880px]')}>
      <div className="flex flex-col gap-4">
        <h2 className={cn('text-2xl font-semibold', titleHidden && 'sr-only')}>{title}</h2>
        {children}
      </div>
      <div className="flex flex-wrap gap-4 justify-end items-center pt-6 mt-6 border-t">
        {footer}
      </div>
    </section>
  );
}
