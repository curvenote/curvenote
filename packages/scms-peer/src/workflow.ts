export type WorkflowState = {
  name: string;
  label: string;
  tags: string[];
  authorOnly: boolean;
  inbox: boolean;
  visible: boolean;
  published: boolean;
};

export type WorkflowTransition = {
  version: number;
  name: string;
  sourceStateName: string | null;
  targetStateName: string;
  labels: { button?: string; action?: string };
  userTriggered: boolean;
  help: string;
  requiredScopes: string[];
  requiresJob: boolean;
};

export type Workflow = {
  version: number;
  name: string;
  label: string;
  states: Record<string, WorkflowState>;
  transitions: WorkflowTransition[];
  initialState: string;
};

export type TransitionResult =
  | { ok: true; state: string }
  | { ok: false; reason: 'unknown-transition' | 'wrong-state' | 'stale' };

export type TransitionContext = {
  note: string | null;
  data: Record<string, unknown>;
  order?: { version: number; seq: number };
};

export type WorkflowPort = {
  start(ref: string): Promise<string>;
  state(ref: string): Promise<string | null>;
  transition(ref: string, name: string, context?: TransitionContext): Promise<TransitionResult>;
};
