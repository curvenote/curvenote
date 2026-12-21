import type { Route } from './+types/route';
import { withAppPlatformAdminContext } from '@curvenote/scms-server';
import {
  ui,
  cn,
  PageFrame,
  getWorkflows,
  getWorkflowNames,
  validateWorkflows,
  registerExtensionWorkflows,
} from '@curvenote/scms-core';
import type { ComponentProps, ReactNode } from 'react';
import { Badge } from '@curvenote/design/badge';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@curvenote/design/empty';
import { CircleCheck, Eye, Globe, Inbox, Lock, Tag, type LucideIcon } from 'lucide-react';
import { extensions } from '../../../extensions/client';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@curvenote/design/accordion';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppPlatformAdminContext(args, { redirectTo: '/app' });
  const extensionWorkflows = registerExtensionWorkflows(extensions);
  // Validate workflows and get any missing ones (pass extensions for proper missing detection)
  const missingWorkflows = validateWorkflows(ctx.$config, extensionWorkflows, extensions);

  // Get all registered workflows
  const workflows = getWorkflows(ctx.$config, extensionWorkflows);
  const workflowNames = getWorkflowNames(ctx.$config, extensionWorkflows);

  // Build status information for each workflow
  const workflowStatus = workflowNames.map((name: string) => {
    const isExtension = name.includes(':');
    const [extensionName, workflowName] = isExtension ? name.split(':') : [undefined, name];

    return {
      name: workflowName,
      isExtension,
      extensionName,
      workflow: workflows[name],
    };
  });

  return {
    workflowStatus,
    missingWorkflows,
    totalWorkflows: workflowNames.length,
    hasMissingWorkflows: missingWorkflows.length > 0,
  };
}

type WorkflowStatus = Awaited<ReturnType<typeof loader>>['workflowStatus'][number];

type BadgeVariant = ComponentProps<typeof Badge>['variant'];

const TAG_VARIANTS: Record<string, BadgeVariant> = {
  ok: 'green',
  error: 'red',
  warning: 'orange',
  end: 'grey',
};

function stateCardClasses(tags: string[]) {
  if (tags.includes('error')) {
    return cn('border-destructive-line bg-destructive-tint');
  }
  if (tags.includes('warning')) {
    return cn('border-warning-line bg-warning-tint');
  }
  if (tags.includes('end')) {
    return cn('bg-muted');
  }
  return cn('bg-card');
}

function StateFlag({
  on,
  variant,
  icon: Icon,
  children,
}: {
  on: boolean;
  variant: BadgeVariant;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <Badge variant={on ? variant : 'outline'} className={cn(!on && 'text-muted-foreground')}>
      <Icon data-icon="inline-start" aria-hidden />
      {children}
    </Badge>
  );
}

function WorkflowCard({ name, isExtension, extensionName, workflow }: WorkflowStatus) {
  return (
    <ui.Card className="p-0">
      <Accordion type="single" collapsible>
        <AccordionItem value="workflow" className="border-none">
          <AccordionTrigger className="items-center px-4 cursor-pointer hover:no-underline">
            <div className="flex items-center justify-between w-full">
              <div>
                <h2 className="text-lg font-semibold">
                  {name}
                  {isExtension && (
                    <span className="ml-2 text-sm text-muted-foreground">
                      (Extension: {extensionName})
                    </span>
                  )}
                </h2>
                <p className="text-sm text-muted-foreground">
                  States: {Object.keys(workflow.states).length} | Transitions:{' '}
                  {workflow.transitions.length}
                </p>
              </div>
              <Badge variant="green">
                <CircleCheck data-icon="inline-start" aria-hidden />
                Valid
              </Badge>
            </div>
          </AccordionTrigger>
          <AccordionContent className="px-0">
            <div className="bg-muted shadow-[inset_0_2px_4px_0_rgba(0,0,0,0.05)]">
              <div className="p-4">
                <h3 className="mb-2 font-semibold">Diagram</h3>
                {workflow.mermaid ? (
                  <ui.MermaidDiagram>{workflow.mermaid}</ui.MermaidDiagram>
                ) : (
                  <Empty className="p-8 border border-dashed bg-card">
                    <EmptyHeader>
                      <EmptyTitle className="text-sm font-normal text-muted-foreground">
                        No diagram available
                      </EmptyTitle>
                      <EmptyDescription className="text-xs">
                        Add a mermaid diagram to this workflow
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </div>

              <div className="p-4">
                <h3 className="mb-2 font-semibold">States</h3>
                <div className="grid gap-2">
                  {Object.entries(workflow.states).map(([stateName, state]) => (
                    <div
                      key={stateName}
                      className={cn(
                        'p-3 text-sm rounded border shadow-sm',
                        stateCardClasses(state.tags),
                      )}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-base font-medium">{state.label}</span>
                        <code className="px-2 py-0.5 font-mono text-xs rounded border bg-muted text-muted-foreground">
                          {state.name}
                        </code>
                      </div>
                      <div className="flex flex-wrap gap-2 mb-1">
                        <StateFlag on={state.visible} variant="blue" icon={Eye}>
                          Visible
                        </StateFlag>
                        <StateFlag on={state.published} variant="default" icon={Globe}>
                          Published
                        </StateFlag>
                        <StateFlag on={state.authorOnly} variant="yellow" icon={Lock}>
                          Author only
                        </StateFlag>
                        <StateFlag on={state.inbox} variant="purple" icon={Inbox}>
                          Inbox
                        </StateFlag>
                        {state.tags.map((tag) => (
                          <Badge
                            key={tag}
                            variant={TAG_VARIANTS[tag] ?? 'secondary'}
                            className="font-mono"
                          >
                            <Tag data-icon="inline-start" aria-hidden />
                            {tag}
                          </Badge>
                        ))}
                      </div>
                      {state.messages && (
                        <div className="mt-1 font-mono text-xs text-muted-foreground">
                          {Object.entries(state.messages).map(([role, msg]) => (
                            <div key={role}>
                              <span className="mr-1 font-bold">{role}:</span>
                              <span>{msg}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4">
                <h3 className="mb-2 font-semibold">Transitions</h3>
                <div className="grid gap-4">
                  {workflow.transitions.map((transition) => (
                    <div
                      key={transition.name}
                      className="p-4 text-sm rounded border shadow-sm bg-card"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="font-medium">
                          {transition.sourceStateName
                            ? workflow.states[transition.sourceStateName].label
                            : 'Any State'}{' '}
                          → {workflow.states[transition.targetStateName].label}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {transition.userTriggered ? 'User Triggered' : 'System Triggered'}
                        </div>
                      </div>

                      <div className="space-y-2 text-sm">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="font-medium">Labels</div>
                            <ul className="mt-1 space-y-1 text-muted-foreground">
                              <li>Button: {transition.labels.button}</li>
                              <li>Confirmation: {transition.labels.confirmation}</li>
                              <li>Success: {transition.labels.success}</li>
                              <li>Action: {transition.labels.action}</li>
                              {transition.labels.inProgress && (
                                <li>In Progress: {transition.labels.inProgress}</li>
                              )}
                            </ul>
                          </div>
                          <div>
                            <div className="font-medium">Options</div>
                            <ul className="mt-1 space-y-1 text-muted-foreground">
                              {transition.requiresJob && (
                                <li>Job Type: {transition.options?.jobType || 'Required'}</li>
                              )}
                              {transition.requiredScopes &&
                                transition.requiredScopes.length > 0 && (
                                  <li>Required Scopes: {transition.requiredScopes.join(', ')}</li>
                                )}
                              {transition.options?.updatesSlug && <li>Updates Slug</li>}
                              {transition.options?.setsPublishedDate && (
                                <li>Sets Published Date</li>
                              )}
                            </ul>
                          </div>
                        </div>
                        {transition.help && (
                          <div className="mt-2 text-sm">
                            <div className="font-medium">Help</div>
                            <p className="text-muted-foreground">{transition.help}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </ui.Card>
  );
}

export default function SystemWorkflows({ loaderData }: Route.ComponentProps) {
  const { workflowStatus, missingWorkflows, totalWorkflows, hasMissingWorkflows } = loaderData;

  // Separate core and extension workflows
  const coreWorkflows = workflowStatus.filter((status: WorkflowStatus) => !status.isExtension);
  const extensionWorkflows = workflowStatus.filter((status: WorkflowStatus) => status.isExtension);

  return (
    <PageFrame title="System Workflows" description="View all workflows in the system.">
      <div className="mb-4">
        <p className="text-lg">
          Total Workflows: {totalWorkflows}
          {hasMissingWorkflows && (
            <span className="ml-2 text-destructive">
              ({missingWorkflows.length} missing workflows)
            </span>
          )}
        </p>
      </div>

      {missingWorkflows.length > 0 && (
        <ui.SimpleAlert
          type="error"
          className="mb-4"
          message={
            <div>
              <h2 className="mb-1 text-base font-semibold">Missing Workflows</h2>
              <ul className="list-disc list-inside">
                {missingWorkflows.map((name: string) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </div>
          }
        />
      )}

      {/* Core Workflows Section */}
      <div className="mb-8">
        <h2 className="mb-4 text-xl font-semibold">Core Workflows</h2>
        <div className="grid gap-4">
          {coreWorkflows.map((status: WorkflowStatus) => (
            <WorkflowCard key={status.name} {...status} />
          ))}
        </div>
      </div>

      {/* Extension Workflows Section */}
      {extensionWorkflows.length > 0 && (
        <div>
          <h2 className="mb-4 text-xl font-semibold">Extension Workflows</h2>
          <div className="grid gap-4">
            {extensionWorkflows.map((status: WorkflowStatus) => (
              <WorkflowCard key={status.name} {...status} />
            ))}
          </div>
        </div>
      )}
    </PageFrame>
  );
}
