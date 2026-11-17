import type { ReactNode } from 'react';
import { Circle, CircleAlert, CircleCheck, CircleDot, Send } from 'lucide-react';
import { SideNav, type NavIcon, type SideNavItem } from '@curvenote/app-shell';
import { NAV_ACCENT, NAV_CLASS_NAME } from '../../components/navigation/PrimaryNav.js';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import type { DraftFormStep } from '../newWorkSteps.js';

type FormStepItemsOptions = {
  steps: Pick<DraftFormStep, 'type' | 'title'>[];
  currentStep: number;
  stepHref: (index: number) => string;
  missingCount: number;
};

type StepIconProps = { className?: string };

function StepDoneIcon({ className }: StepIconProps) {
  return (
    <>
      <span className="sr-only">Done: </span>
      <CircleCheck className={className} aria-hidden />
    </>
  );
}

function StepWarningIcon({ className }: StepIconProps) {
  return (
    <>
      <span className="sr-only">Done, items missing: </span>
      <CircleAlert className={cn(className, 'text-amber-700 dark:text-amber-400')} aria-hidden />
    </>
  );
}

function stepIcon(index: number, currentStep: number, warns: boolean): NavIcon {
  if (index > currentStep) {
    return Circle;
  }
  if (index === currentStep) {
    return CircleDot;
  }
  if (warns) {
    return StepWarningIcon;
  }
  return StepDoneIcon;
}

function formStepItems({
  steps,
  currentStep,
  stepHref,
  missingCount,
}: FormStepItemsOptions): SideNavItem[] {
  return steps.map((step, index) => {
    const warns = step.type === 'checks' && missingCount > 0;
    const item: SideNavItem = {
      id: `step-${index + 1}`,
      label: step.title,
      icon: stepIcon(index, currentStep, warns),
      to: stepHref(index),
      active: index === currentStep,
      disabled: index > currentStep,
    };
    if (warns && index <= currentStep) {
      item.badge = <ui.Badge variant="warning">{missingCount} missing</ui.Badge>;
    }
    return item;
  });
}

type FormStepsNavProps = FormStepItemsOptions & {
  header: ReactNode;
  back: { label: string; url: string };
};

export function FormStepsNav({ header, back, ...options }: FormStepsNavProps) {
  return (
    <SideNav
      title="Submission"
      icon={Send}
      header={header}
      sections={[
        { id: 'back', label: back.label, to: back.url, items: [] },
        { id: 'steps', items: formStepItems(options) },
      ]}
      storageKey="scms-submenu"
      dockAt="lg"
      level={1}
      accent={NAV_ACCENT}
      className={cn(NAV_CLASS_NAME, 'bg-background')}
    />
  );
}
