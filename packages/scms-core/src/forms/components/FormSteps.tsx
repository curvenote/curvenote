import { Circle, CircleAlert, CircleCheck, CircleDot } from 'lucide-react';
import { Link } from 'react-router';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import type { DraftFormStep } from '../newWorkSteps.js';

type StepState = 'done' | 'current' | 'upcoming';

function stepState(index: number, currentStep: number, furthestStep: number): StepState {
  if (index === currentStep) {
    return 'current';
  }
  if (index > furthestStep) {
    return 'upcoming';
  }
  return 'done';
}

type StepIconProps = { state: StepState; warns: boolean };

function StepIcon({ state, warns }: StepIconProps) {
  const className = 'w-6 h-6 shrink-0';
  if (state === 'upcoming') {
    return <Circle className={cn(className, 'p-1 text-muted-foreground')} aria-hidden />;
  }
  if (state === 'current') {
    return (
      <CircleDot
        className={cn(className, 'rounded-full ring-4 text-primary ring-primary/20')}
        aria-hidden
      />
    );
  }
  if (warns) {
    return (
      <>
        <span className="sr-only">Done, items missing: </span>
        <CircleAlert className={cn(className, 'text-amber-700 dark:text-amber-400')} aria-hidden />
      </>
    );
  }
  return (
    <>
      <span className="sr-only">Done: </span>
      <CircleCheck
        className={cn(className, 'fill-primary text-primary-foreground stroke-[2.5]')}
        aria-hidden
      />
    </>
  );
}

type FormStepsProps = {
  steps: Pick<DraftFormStep, 'type' | 'title'>[];
  currentStep: number;
  furthestStep: number;
  stepHref: (index: number) => string;
  missingCount: number;
  label: string;
  status?: string;
  context?: string;
};

export function FormSteps({
  steps,
  currentStep,
  furthestStep,
  stepHref,
  missingCount,
  label,
  status,
  context,
}: FormStepsProps) {
  const next = steps[currentStep + 1];
  return (
    <nav aria-label="Submission steps" className="flex flex-col gap-3 w-full @3xl:w-52">
      <div className="flex gap-4 justify-between items-baseline text-xs text-muted-foreground">
        <div className="flex gap-2 items-center whitespace-nowrap">
          <span className="font-medium tracking-widest uppercase">{label}</span>
          {status && <ui.Badge variant="outline">{status}</ui.Badge>}
          {context && <span className="@3xl:hidden">{`· ${context}`}</span>}
        </div>
        <p>
          <span className="hidden @3xl:inline">{`${currentStep + 1}/${steps.length}`}</span>
          <span className="@3xl:hidden">{`Step ${currentStep + 1} of ${steps.length}`}</span>
        </p>
      </div>
      <ol className="flex @3xl:flex-col">
        {steps.map((step, index) => {
          const state = stepState(index, currentStep, furthestStep);
          const warns = step.type === 'checks' && missingCount > 0;
          const content = (
            <>
              <StepIcon state={state} warns={warns && state === 'done'} />
              <span
                className={cn(
                  'sr-only @3xl:not-sr-only text-sm',
                  state === 'current' && 'font-semibold text-foreground',
                  state === 'upcoming' && 'text-muted-foreground',
                )}
              >
                {step.title}
              </span>
              {warns && state !== 'upcoming' && (
                <ui.Badge variant="orange" className="hidden @3xl:inline-flex">
                  {missingCount} missing
                </ui.Badge>
              )}
            </>
          );
          return (
            <li
              key={index}
              className="flex flex-1 items-center last:flex-none @3xl:flex-none @3xl:flex-col @3xl:items-stretch"
            >
              {state === 'upcoming' ? (
                <span aria-disabled="true" className="flex gap-3 items-center">
                  {content}
                </span>
              ) : (
                <Link
                  to={stepHref(index)}
                  aria-current={state === 'current' ? 'step' : undefined}
                  className="flex gap-3 items-center hover:underline"
                >
                  {content}
                </Link>
              )}
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'flex-1 mx-2 h-0.5 @3xl:flex-none @3xl:mx-0 @3xl:my-1 @3xl:ml-[11px] @3xl:h-5 @3xl:w-0.5',
                    index < furthestStep ? 'bg-primary' : 'bg-border',
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
      <p aria-hidden className="flex justify-between text-sm @3xl:hidden">
        <span className="font-semibold">{steps[currentStep].title}</span>
        {next && <span className="text-muted-foreground">{`Next: ${next.title}`}</span>}
      </p>
    </nav>
  );
}
