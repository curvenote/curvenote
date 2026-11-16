import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';

type FormStepsProps = {
  steps: { title: string }[];
  currentStep: number;
  stepHref: (index: number) => string;
};

function FormSteps({ steps, currentStep, stepHref }: FormStepsProps) {
  return (
    <ol
      className="grid gap-x-2 gap-y-4 text-sm"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((step, index) => {
        const done = index < currentStep;
        const current = index === currentStep;
        return (
          <li
            key={index}
            aria-current={current ? 'step' : undefined}
            title={step.title}
            className={cn(
              'min-w-0 truncate text-muted-foreground',
              done && 'font-medium text-foreground',
              current && 'font-medium text-primary',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'block mb-2 w-full h-1 rounded-full bg-muted',
                done && 'bg-foreground',
                current && 'bg-primary',
              )}
            />
            {done && (
              <>
                <Check className="inline mr-1 w-3.5 h-3.5 align-[-2px]" aria-hidden />
                <span className="sr-only">Done:</span>
              </>
            )}
            <span className="mr-1.5">{index + 1}</span>
            {done ? (
              <Link to={stepHref(index)} className="hover:underline">
                {step.title}
              </Link>
            ) : (
              step.title
            )}
          </li>
        );
      })}
    </ol>
  );
}

type FormFrameProps = FormStepsProps & {
  title: string;
  titleHidden?: boolean;
  header?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
};

export function FormFrame({
  title,
  titleHidden,
  header,
  steps,
  currentStep,
  stepHref,
  children,
  footer,
}: FormFrameProps) {
  const step = steps[currentStep];
  return (
    <ui.Card className="rounded-lg divide-y shadow-md">
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        {header}
        <FormSteps steps={steps} currentStep={currentStep} stepHref={stepHref} />
      </div>
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        <ui.CardTitle className={cn('text-xl', titleHidden && 'sr-only')}>
          {step?.title ?? title}
        </ui.CardTitle>
        {children}
      </div>
      <div className="flex flex-wrap gap-4 items-center justify-end p-4 sm:p-6">{footer}</div>
    </ui.Card>
  );
}
