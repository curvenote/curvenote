import { useId } from 'react';
import * as ui from '../../components/ui/index.js';
import { answerField, type QuestionAnswers } from '../questions.js';
import type { QuestionsStepConfig } from '../schema.js';

type QuestionsStepProps = {
  step: QuestionsStepConfig;
  answers: QuestionAnswers;
  readOnly?: boolean;
};

type QuestionConfig = QuestionsStepConfig['questions'][number];

function chosenOption(question: QuestionConfig, answers: QuestionAnswers) {
  return question.options.find(({ id }) => id === answers[question.id]);
}

type ReadOnlyQuestionsProps = Pick<QuestionsStepProps, 'step' | 'answers'>;

function ReadOnlyQuestions({ step, answers }: ReadOnlyQuestionsProps) {
  return (
    <dl className="flex flex-col gap-4 text-sm">
      {step.questions.map((question) => (
        <div key={question.id} className="flex flex-col gap-1">
          <dt className="font-medium">{question.title}</dt>
          <dd>{chosenOption(question, answers)?.label ?? 'Not answered'}</dd>
        </div>
      ))}
    </dl>
  );
}

type QuestionFieldsetProps = { question: QuestionConfig; answers: QuestionAnswers };

function QuestionFieldset({ question, answers }: QuestionFieldsetProps) {
  const questionId = useId();
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{question.title}</legend>
      <ui.RadioGroup
        name={answerField(question.id)}
        defaultValue={chosenOption(question, answers)?.id}
      >
        {question.options.map((option) => (
          <div key={option.id} className="flex items-center gap-2">
            <ui.RadioGroupItem value={option.id} id={`${questionId}-${option.id}`} />
            <ui.Label htmlFor={`${questionId}-${option.id}`} className="font-normal">
              {option.label}
            </ui.Label>
          </div>
        ))}
      </ui.RadioGroup>
    </fieldset>
  );
}

export function QuestionsStep({ step, answers, readOnly }: QuestionsStepProps) {
  if (readOnly) {
    return <ReadOnlyQuestions step={step} answers={answers} />;
  }

  return (
    <div className="flex flex-col gap-8">
      {step.questions.map((question) => (
        <QuestionFieldset key={question.id} question={question} answers={answers} />
      ))}
    </div>
  );
}
