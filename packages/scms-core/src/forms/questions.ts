import { z } from 'zod';
import type { QuestionsStepConfig } from './schema.js';
import type { StepCheckOptions, StepEntriesCheck } from './steps.js';

export const questionAnswersSchema = z.record(z.string(), z.string());

export type QuestionAnswers = z.infer<typeof questionAnswersSchema>;

export function answerField(questionId: string): string {
  return `answer:${questionId}`;
}

export function postedQuestionAnswers(step: QuestionsStepConfig, form: FormData): QuestionAnswers {
  const answers: QuestionAnswers = {};
  for (const { id } of step.questions) {
    const answer = form.get(answerField(id));
    if (typeof answer === 'string' && answer) {
      answers[id] = answer;
    }
  }
  return answers;
}

export function stoppedQuestion(step: QuestionsStepConfig, answers: QuestionAnswers) {
  return step.questions.find(({ id, options }) =>
    options.some((option) => option.id === answers[id] && option.stop),
  );
}

export function checkQuestionAnswers(
  step: QuestionsStepConfig,
  posted: QuestionAnswers,
  { complete }: StepCheckOptions,
): StepEntriesCheck {
  const unknown = step.questions.find(
    ({ id, options }) => posted[id] && !options.some((option) => option.id === posted[id]),
  );
  if (unknown) {
    return { ok: false, message: `Unknown answer for "${unknown.title}"` };
  }
  const stopped = stoppedQuestion(step, posted);
  if (complete && stopped) {
    return { ok: false, message: `Change your answer to "${stopped.title}" to continue` };
  }
  const unanswered = step.questions.find(({ id }) => !posted[id]);
  if (complete && unanswered) {
    return { ok: false, message: `Answer "${unanswered.title}" to continue` };
  }
  const answered = step.questions.filter(({ id }) => posted[id]).map(({ id }) => [id, posted[id]]);
  return { ok: true, entries: Object.fromEntries(answered) };
}
