import type { Workflow } from '@curvenote/scms-core';
import {
  TRANSITION_MESSAGE_TYPES,
  type TransitionMessages,
  type TransitionMessageType,
} from '@curvenote/submission-receiver';

function isTransitionMessageType(value: unknown): value is TransitionMessageType {
  return (TRANSITION_MESSAGE_TYPES as readonly unknown[]).includes(value);
}

export function transitionMessagesFrom(workflow: Workflow): TransitionMessages {
  const messages: TransitionMessages = {};
  for (const transition of workflow.transitions) {
    const message = transition.options?.message;
    messages[transition.name] = null;
    if (isTransitionMessageType(message)) {
      messages[transition.name] = message;
    }
  }
  return messages;
}
