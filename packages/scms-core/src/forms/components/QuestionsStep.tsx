import { useId, useState } from 'react';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import { answerField, stoppedQuestion, type QuestionAnswers } from '../questions.js';
import type { QuestionsStepConfig } from '../schema.js';
import { Label } from '@curvenote/design/label';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';

type QuestionsStepProps = {
  step: QuestionsStepConfig;
  answers: QuestionAnswers;
  readOnly?: boolean;
  onStopChange?: (stopped: boolean) => void;
};

type QuestionConfig = QuestionsStepConfig['questions'][number];

function chosenOption(question: QuestionConfig, answers: QuestionAnswers) {
  return question.options.find(({ id }) => id === answers[question.id]);
}

type ReadOnlyQuestionsProps = Pick<QuestionsStepProps, 'step' | 'answers'>;

type ReadOnlyAnswerProps = { question: QuestionConfig; answers: QuestionAnswers };

function ReadOnlyAnswer({ question, answers }: ReadOnlyAnswerProps) {
  const option = chosenOption(question, answers);
  if (!option) {
    return (
      <li className="px-3 py-1 rounded-full border border-dashed text-muted-foreground">
        {question.title} Not answered
      </li>
    );
  }
  return (
    <li
      title={question.title}
      className="px-3 py-1 font-medium rounded-full bg-primary/10 text-primary"
    >
      <span className="sr-only">{question.title} </span>
      {option.label}
    </li>
  );
}

function ReadOnlyQuestions({ step, answers }: ReadOnlyQuestionsProps) {
  return (
    <ul className="flex flex-wrap gap-2 text-sm">
      {step.questions.map((question) => (
        <ReadOnlyAnswer key={question.id} question={question} answers={answers} />
      ))}
    </ul>
  );
}

type AnswerInputProps = {
  question: QuestionConfig;
  picked: string | undefined;
  onPick: (optionId: string) => void;
};

function RadioAnswer({ question, picked, onPick }: AnswerInputProps) {
  const questionId = useId();
  return (
    <RadioGroup
      name={answerField(question.id)}
      defaultValue={picked}
      onValueChange={onPick}
      className="overflow-hidden gap-0 rounded-md border divide-y bg-background"
    >
      {question.options.map((option) => (
        <div
          key={option.id}
          className={cn(
            'flex gap-3 items-center px-4 py-3',
            option.id === picked && 'bg-primary/5',
          )}
        >
          <RadioGroupItem value={option.id} id={`${questionId}-${option.id}`} />
          <Label
            htmlFor={`${questionId}-${option.id}`}
            className="flex-1 font-normal leading-snug cursor-pointer"
          >
            {option.label}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

function SelectAnswer({ question, picked, onPick }: AnswerInputProps) {
  return (
    <>
      <input type="hidden" name={answerField(question.id)} value={picked ?? ''} />
      <ui.Select value={picked ?? ''} onValueChange={onPick}>
        <ui.SelectTrigger aria-label={question.title} className="w-full max-w-sm">
          <ui.SelectValue placeholder="Choose one" />
        </ui.SelectTrigger>
        <ui.SelectContent>
          {question.options.map((option) => (
            <ui.SelectItem key={option.id} value={option.id}>
              {option.label}
            </ui.SelectItem>
          ))}
        </ui.SelectContent>
      </ui.Select>
    </>
  );
}

function answerInputFor(question: QuestionConfig) {
  if (question.display === 'select') {
    return SelectAnswer;
  }
  return RadioAnswer;
}

function QuestionFieldset({ question, picked, onPick }: AnswerInputProps) {
  const stop = question.options.find(({ id }) => id === picked)?.stop;
  const AnswerInput = answerInputFor(question);
  return (
    <fieldset className="flex flex-col py-6 first:pt-0 last:pb-0">
      <legend className="float-left mb-4 w-full text-lg font-semibold">{question.title}</legend>
      <AnswerInput question={question} picked={picked} onPick={onPick} />
      {stop && (
        <ui.SimpleAlert
          type="error"
          size="compact"
          className="mt-3"
          message={
            <>
              <strong>This submission can’t continue.</strong> {stop}
            </>
          }
        />
      )}
    </fieldset>
  );
}

function savedPicks(step: QuestionsStepConfig, answers: QuestionAnswers): QuestionAnswers {
  const picks: QuestionAnswers = {};
  for (const question of step.questions) {
    const option = chosenOption(question, answers);
    if (option) {
      picks[question.id] = option.id;
    }
  }
  return picks;
}

type EditableQuestionsProps = Pick<QuestionsStepProps, 'step' | 'answers' | 'onStopChange'>;

function EditableQuestions({ step, answers, onStopChange }: EditableQuestionsProps) {
  const [picks, setPicks] = useState(() => savedPicks(step, answers));
  function pick(questionId: string, optionId: string) {
    const next = { ...picks, [questionId]: optionId };
    setPicks(next);
    onStopChange?.(stoppedQuestion(step, next) !== undefined);
  }
  return (
    <div className="flex flex-col divide-y">
      {step.questions.map((question) => (
        <QuestionFieldset
          key={question.id}
          question={question}
          picked={picks[question.id]}
          onPick={(optionId) => pick(question.id, optionId)}
        />
      ))}
    </div>
  );
}

export function QuestionsStep({ step, answers, readOnly, onStopChange }: QuestionsStepProps) {
  if (readOnly) {
    return <ReadOnlyQuestions step={step} answers={answers} />;
  }
  return <EditableQuestions step={step} answers={answers} onStopChange={onStopChange} />;
}
