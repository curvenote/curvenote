import type { ReactNode } from 'react';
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
    <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {steps.map((step, index) => (
        <li
          key={index}
          aria-current={index === currentStep ? 'step' : undefined}
          className={cn(
            'text-muted-foreground',
            index === currentStep && 'font-medium text-foreground',
          )}
        >
          <span className="mr-1">{index + 1}</span>
          {index < currentStep ? (
            <Link to={stepHref(index)} className="hover:underline">
              {step.title}
            </Link>
          ) : (
            step.title
          )}
        </li>
      ))}
    </ol>
  );
}

type FormFrameProps = FormStepsProps & {
  title: string;
  children: ReactNode;
  footer: ReactNode;
};

export function FormFrame({
  title,
  steps,
  currentStep,
  stepHref,
  children,
  footer,
}: FormFrameProps) {
  const step = steps[currentStep];
  return (
    <ui.Card>
      <ui.CardHeader className="gap-4">
        <FormSteps steps={steps} currentStep={currentStep} stepHref={stepHref} />
        <ui.CardTitle>{step?.title ?? title}</ui.CardTitle>
      </ui.CardHeader>
      <ui.CardContent>{children}</ui.CardContent>
      <ui.CardFooter className="flex flex-wrap items-center justify-end gap-4">
        {footer}
      </ui.CardFooter>
    </ui.Card>
  );
}
