import type { ReactNode } from 'react';
import * as ui from '../../components/ui/index.js';

type FormFrameProps = {
  title: string;
  steps: { title: string }[];
  currentStep: number;
  children: ReactNode;
  footer: ReactNode;
};

export function FormFrame({ title, steps, currentStep, children, footer }: FormFrameProps) {
  const step = steps[currentStep];
  return (
    <ui.Card>
      <ui.CardHeader>
        <p className="text-sm text-muted-foreground">
          Step {currentStep + 1} of {steps.length}
        </p>
        <ui.CardTitle>{step?.title ?? title}</ui.CardTitle>
      </ui.CardHeader>
      <ui.CardContent>{children}</ui.CardContent>
      <ui.CardFooter className="flex flex-wrap items-center justify-end gap-4">
        {footer}
      </ui.CardFooter>
    </ui.Card>
  );
}
