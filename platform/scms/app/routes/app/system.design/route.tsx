import type { Route } from './+types/route';
import { withAppSystemContext } from '@curvenote/scms-server';
import {
  PageFrame,
  PageViewsLayout,
  REPLACES_SECTION_MENU,
  shouldRevalidatePageView,
  SystemAdminBadge,
  usePageView,
  type PageView,
  type Workflow,
  ui,
  FrameHeader,
  resolveExtensionDesignLoaderData,
  ExtensionDesignTabLoaderDataProvider,
  system,
} from '@curvenote/scms-core';
import { ExternalLink, FileText, History, Link2, LockOpen, Palette } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { extensions as clientExtensions } from '../../../extensions/client';
import { extensions as serverExtensions } from '../../../extensions/server';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppSystemContext(args, [system.design.read]);
  const extensionDesignLoaderData = await resolveExtensionDesignLoaderData(ctx, serverExtensions);
  return { extensionDesignLoaderData };
}

export const meta: Route.MetaFunction = () => {
  return [{ title: 'Design System - Curvenote' }];
};

export const handle = REPLACES_SECTION_MENU;
export const shouldRevalidate = shouldRevalidatePageView;

function ComponentSection({
  id,
  title,
  children,
  note,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="mb-12" id={id}>
      <h2 className="mb-2 text-xl font-semibold text-foreground">{title}</h2>
      {note && <p className="mb-4 text-sm italic text-muted-foreground">{note}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {children}
      </div>
    </div>
  );
}

function ComponentCard({
  component,
  title,
  metadata,
  sourceUrl,
}: {
  component: React.ReactNode;
  title: string;
  metadata: string;
  sourceUrl?: string;
}) {
  return (
    <div className="relative flex flex-col items-center p-4 space-y-3 bg-card border rounded-lg">
      <div className="flex items-center justify-center min-h-[40px]">{component}</div>
      <div className="space-y-1 text-center">
        <div className="text-sm font-medium text-foreground">{title}</div>
        <div className="font-mono text-xs text-muted-foreground break-words">{metadata}</div>
      </div>
      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute flex items-center gap-1 text-xs text-link transition-colors right-2 bottom-2 hover:underline"
        >
          go to source
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}

function TableOfContents() {
  const sections = [
    { id: 'toast', title: 'Toast' },
    { id: 'simple-alerts', title: 'Simple Alerts' },
    { id: 'chips', title: 'Chips' },
    { id: 'status-badges', title: 'Status Badges' },
    { id: 'badge', title: 'Badge' },
    { id: 'submission-badge-default', title: 'Submission Badge - Default' },
    { id: 'submission-badge-outline', title: 'Submission Badge - Outline' },
    { id: 'submission-badge-with-link-default', title: 'With Link (Default)' },
    { id: 'submission-badge-with-link-outline', title: 'With Link (Outline)' },
    { id: 'submission-badge-with-site-default', title: 'With Site (Default)' },
    { id: 'submission-badge-with-site-outline', title: 'With Site (Outline)' },
  ];

  const handleClick = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="p-4 mb-8 bg-card border rounded-lg">
      <h2 className="mb-4 text-lg font-semibold text-foreground">Table of Contents</h2>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {sections.map((section, index) => (
          <div key={section.id} className="flex items-center">
            <button
              onClick={() => handleClick(section.id)}
              className="text-link transition-colors hover:underline"
            >
              {section.title}
            </button>
            {index < sections.length - 1 && <span className="ml-2 text-muted-foreground">•</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

// Mock data for SubmissionVersionBadge
const mockSubmissionVersion = {
  id: 'sv-123',
  status: 'published',
  submission: {
    id: 'sub-456',
    site: {
      name: 'cn-testing',
      title: 'CN Testing',
      metadata: {
        logo: 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-blue.svg',
      },
    },
    collection: {
      workflow: 'peer-review',
    },
  },
};

const mockWorkflows: Record<string, Workflow> = {
  'peer-review': {
    version: 1,
    name: 'peer-review',
    label: 'Peer Review Workflow',
    initialState: 'draft',
    states: {
      draft: {
        name: 'draft',
        label: 'Draft',
        tags: [],
        authorOnly: true,
        inbox: false,
        visible: false,
        published: false,
      },
      submitted: {
        name: 'submitted',
        label: 'Under Review',
        tags: [],
        authorOnly: false,
        inbox: true,
        visible: true,
        published: false,
      },
      published: {
        name: 'published',
        label: 'Published',
        tags: ['end'],
        authorOnly: false,
        inbox: false,
        visible: true,
        published: true,
      },
      rejected: {
        name: 'rejected',
        label: 'Rejected',
        tags: ['end', 'error'],
        authorOnly: false,
        inbox: false,
        visible: true,
        published: false,
      },
      'revision-required': {
        name: 'revision-required',
        label: 'Revision Required',
        tags: ['warning'],
        authorOnly: false,
        inbox: true,
        visible: true,
        published: false,
      },
    },
    transitions: [],
  },
};

type ExtensionDesignTab = {
  id: string;
  label: string;
  Component: React.ComponentType;
};

function getExtensionDesignTabs(): ExtensionDesignTab[] {
  return clientExtensions
    .map((extension) => {
      const Component = extension.getDesigns?.();
      if (!Component) return null;
      return {
        id: extension.id,
        label: extension.name,
        Component,
      } satisfies ExtensionDesignTab;
    })
    .filter((tab): tab is ExtensionDesignTab => tab !== null);
}

export default function SystemDesign() {
  const { extensionDesignLoaderData } = useLoaderData<typeof loader>();
  const extensionTabs = getExtensionDesignTabs();
  // Core, then each extension's designs, each a view in the page's own menu (`?tab=<extension>`)
  const views: PageView[] = [
    { id: 'core', label: 'Core', icon: 'palette' },
    ...extensionTabs.map(({ id, label }) => ({ id, label, icon: id })),
  ];
  const view = usePageView(views);
  const extensionTab = extensionTabs.find(({ id }) => id === view);

  return (
    <PageViewsLayout
      title="Design"
      icon="admin.design"
      baseUrl="/app/system/design"
      back={{ label: 'System Settings', url: '/app/system' }}
      views={views}
      current={view}
      extensions={clientExtensions}
    >
      <PageFrame
        title="Design"
        header={<FrameHeader icon={<Palette />} title="Design" subtitle="Standard UI components" />}
      >
        <SystemAdminBadge />

        <div className="mx-auto mt-6 w-full max-w-7xl">
          {extensionTab ? (
            <ExtensionDesignTabLoaderDataProvider
              loaderData={extensionDesignLoaderData?.[extensionTab.id]}
            >
              <extensionTab.Component />
            </ExtensionDesignTabLoaderDataProvider>
          ) : (
            <CoreDesigns />
          )}
        </div>
      </PageFrame>
    </PageViewsLayout>
  );
}

function CoreDesigns() {
  return (
    <div className="space-y-12">
      <TableOfContents />

      {/* Toast Section */}
      <ComponentSection id="toast" title="Toast">
        <ComponentCard
          component={
            <ui.Button
              onClick={() =>
                ui.toastInfo('This is an info message', {
                  description: 'Additional details about the information',
                })
              }
              variant="outline"
            >
              Show Info Toast
            </ui.Button>
          }
          title="Info"
          metadata="toastInfo(message, options)"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/toast.tsx"
        />

        <ComponentCard
          component={
            <ui.Button
              onClick={() =>
                ui.toastSuccess('Operation completed successfully!', {
                  description: 'Your changes have been saved',
                })
              }
              variant="outline"
              className="text-success border-success-line hover:bg-success-tint"
            >
              Show Success Toast
            </ui.Button>
          }
          title="Success"
          metadata="toastSuccess(message, options)"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/toast.tsx"
        />

        <ComponentCard
          component={
            <ui.Button
              onClick={() =>
                ui.toastWarning('Please check your input', {
                  description: 'Some fields require your attention',
                })
              }
              variant="outline"
              className="text-yellow border-yellow-line hover:bg-yellow-tint"
            >
              Show Warning Toast
            </ui.Button>
          }
          title="Warning"
          metadata="toastWarning(message, options)"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/toast.tsx"
        />

        <ComponentCard
          component={
            <ui.Button
              onClick={() =>
                ui.toastError('Something went wrong', {
                  description: 'Please try again later or contact support',
                })
              }
              variant="outline"
              className="text-destructive border-destructive-line hover:bg-destructive-tint"
            >
              Show Error Toast
            </ui.Button>
          }
          title="Error"
          metadata="toastError(message, options)"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/toast.tsx"
        />
      </ComponentSection>

      {/* Simple Alerts Section */}
      <div className="mb-12" id="simple-alerts">
        <h2 className="mb-2 text-xl font-semibold text-foreground">Simple Alerts</h2>
        <div className="grid max-w-2xl grid-cols-1 gap-4">
          <ComponentCard
            component={
              <ui.SimpleAlert
                type="info"
                size="compact"
                message="This is an informational message to provide context about an action."
              />
            }
            title="Info (Compact)"
            metadata='type="info" size="compact"'
            sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SimpleAlert.tsx"
          />

          <ComponentCard
            component={
              <ui.SimpleAlert
                type="success"
                size="compact"
                message="Operation completed successfully! Your changes have been saved."
              />
            }
            title="Success (Compact)"
            metadata='type="success" size="compact"'
            sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SimpleAlert.tsx"
          />

          <ComponentCard
            component={
              <ui.SimpleAlert
                type="warning"
                size="compact"
                message="Please review your input. Some fields may require attention."
              />
            }
            title="Warning (Compact)"
            metadata='type="warning" size="compact"'
            sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SimpleAlert.tsx"
          />

          <ComponentCard
            component={
              <ui.SimpleAlert
                type="error"
                size="compact"
                message="An error occurred while processing your request. Please try again."
              />
            }
            title="Error (Compact)"
            metadata='type="error" size="compact"'
            sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SimpleAlert.tsx"
          />

          <ComponentCard
            component={
              <ui.SimpleAlert
                type="neutral"
                size="normal"
                message="This is a neutral message that provides general information."
              />
            }
            title="Neutral (Normal)"
            metadata='type="neutral" size="normal"'
            sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SimpleAlert.tsx"
          />
        </div>
      </div>

      {/* Submission Badges Section */}
      <ComponentSection id="chips" title="Submission Badges">
        <ComponentCard
          component={<ui.SubmissionStatusBadge status="PUBLISHED" label="Published" />}
          title="Published"
          metadata='status="PUBLISHED"'
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={<ui.SubmissionStatusBadge status="RETRACTED" label="Retracted" />}
          title="Retracted"
          metadata='status="RETRACTED"'
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={
            <ui.Badge variant="outline">
              <Link2 data-icon="inline-start" aria-hidden />
              Slug
            </ui.Badge>
          }
          title="Slug"
          metadata="variant='outline'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={
            <ui.Badge variant="teal">
              <FileText data-icon="inline-start" aria-hidden />
              Research Article
            </ui.Badge>
          }
          title="Submission Kind"
          metadata="variant='teal'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={
            <ui.Badge variant="blue">
              <LockOpen data-icon="inline-start" aria-hidden />
              Special Issue: AI Research
            </ui.Badge>
          }
          title="Collection"
          metadata="variant='blue'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={
            <ui.Badge variant="secondary">
              <History data-icon="inline-start" aria-hidden />3 days old
            </ui.Badge>
          }
          title="Age"
          metadata="variant='secondary'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/ee/sites/src/components/Chips.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="outline">2 weeks ago</ui.Badge>}
          title="Last Activity"
          metadata="variant='outline'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/platform/scms/app/routes/app/works._index/WorkListItem.tsx"
        />
      </ComponentSection>

      <ComponentSection id="status-badges" title="Status Badges">
        {Object.keys(ui.SUBMISSION_STATUS_LOOKS).map((status) => (
          <ComponentCard
            key={status}
            component={<ui.SubmissionStatusBadge status={status} />}
            title={status}
            metadata={`variant='${ui.SUBMISSION_STATUS_LOOKS[status].variant}'`}
            sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/scms-core/src/components/ui/StatusBadge.tsx"
          />
        ))}
      </ComponentSection>

      {/* Badge Section: the design library's badge (packages/design) */}
      <ComponentSection id="badge" title="Badge">
        <ComponentCard
          component={<ui.Badge>Default</ui.Badge>}
          title="Default"
          metadata="variant='default'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="secondary">Secondary</ui.Badge>}
          title="Secondary"
          metadata="variant='secondary'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="destructive">Destructive</ui.Badge>}
          title="Destructive"
          metadata="variant='destructive'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="outline">Outline</ui.Badge>}
          title="Outline"
          metadata="variant='outline'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="ghost">Ghost</ui.Badge>}
          title="Ghost"
          metadata="variant='ghost'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="link">Link</ui.Badge>}
          title="Link"
          metadata="variant='link'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="green">Green</ui.Badge>}
          title="Green"
          metadata="variant='green'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="teal">Teal</ui.Badge>}
          title="Teal"
          metadata="variant='teal'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="blue">Blue</ui.Badge>}
          title="Blue"
          metadata="variant='blue'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="purple">Purple</ui.Badge>}
          title="Purple"
          metadata="variant='purple'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="pink">Pink</ui.Badge>}
          title="Pink"
          metadata="variant='pink'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="red">Red</ui.Badge>}
          title="Red"
          metadata="variant='red'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="orange">Orange</ui.Badge>}
          title="Orange"
          metadata="variant='orange'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="yellow">Yellow</ui.Badge>}
          title="Yellow"
          metadata="variant='yellow'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />

        <ComponentCard
          component={<ui.Badge variant="grey">Grey</ui.Badge>}
          title="Grey"
          metadata="variant='grey'"
          sourceUrl="https://github.com/curvenote/curvenote/blob/main/packages/design/registry/ui/badge.tsx"
        />
      </ComponentSection>

      {/* Submission Version Badge - Default Variant */}
      <ComponentSection id="submission-badge-default" title="Submission Version Badge - Default">
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="default"
            />
          }
          title="Draft"
          metadata="status='draft' variant='default' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="default"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='default' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="default"
            />
          }
          title="Published"
          metadata="status='published' variant='default' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="default"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='default' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="default"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='default' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx"
        />
      </ComponentSection>

      {/* Submission Version Badge - Outline Variant */}
      <ComponentSection id="submission-badge-outline" title="Submission Version Badge - Outline">
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="outline"
            />
          }
          title="Draft"
          metadata="status='draft' variant='outline' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L65-L84"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="outline"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='outline' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L65-L84"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="outline"
            />
          }
          title="Published"
          metadata="status='published' variant='outline' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L65-L84"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="outline"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='outline' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L65-L84"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={false}
              variant="outline"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='outline' showLink=false"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L65-L84"
        />
      </ComponentSection>

      {/* Submission Version Badge - With Link (Default) */}
      <ComponentSection
        id="submission-badge-with-link-default"
        title="Submission Version Badge - With Link (Default)"
        note="These components have hover effects when you interact with them."
      >
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="default"
            />
          }
          title="Draft"
          metadata="status='draft' variant='default' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="default"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='default' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="default"
            />
          }
          title="Published"
          metadata="status='published' variant='default' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="default"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='default' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="default"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='default' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />
      </ComponentSection>

      {/* Submission Version Badge - With Link (Outline) */}
      <ComponentSection
        id="submission-badge-with-link-outline"
        title="Submission Version Badge - With Link (Outline)"
        note="These components have hover effects when you interact with them."
      >
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="outline"
            />
          }
          title="Draft"
          metadata="status='draft' variant='outline' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="outline"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='outline' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="outline"
            />
          }
          title="Published"
          metadata="status='published' variant='outline' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="outline"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='outline' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showLink={true}
              variant="outline"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='outline' showLink=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L115-L127"
        />
      </ComponentSection>

      {/* Submission Version Badge - With Site (Default) */}
      <ComponentSection
        id="submission-badge-with-site-default"
        title="Submission Version Badge - With Site (Default)"
        note="These components have hover effects when you interact with them."
      >
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="default"
            />
          }
          title="Draft"
          metadata="status='draft' variant='default' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="default"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='default' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="default"
            />
          }
          title="Published"
          metadata="status='published' variant='default' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="default"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='default' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="default"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='default' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />
      </ComponentSection>

      {/* Submission Version Badge - With Site (Outline) */}
      <ComponentSection
        id="submission-badge-with-site-outline"
        title="Submission Version Badge - With Site (Outline)"
        note="These components have hover effects when you interact with them."
      >
        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'draft',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="outline"
            />
          }
          title="Draft"
          metadata="status='draft' variant='outline' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'submitted',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="outline"
            />
          }
          title="Under Review"
          metadata="status='submitted' variant='outline' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'published',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="outline"
            />
          }
          title="Published"
          metadata="status='published' variant='outline' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'rejected',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="outline"
            />
          }
          title="Rejected"
          metadata="status='rejected' variant='outline' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />

        <ComponentCard
          component={
            <ui.SubmissionVersionBadge
              submissionVersion={{
                ...mockSubmissionVersion,
                status: 'revision-required',
              }}
              workflows={mockWorkflows}
              basePath="/app"
              workVersionId="wv-123"
              showSite={true}
              variant="outline"
            />
          }
          title="Revision Required"
          metadata="status='revision-required' variant='outline' showSite=true"
          sourceUrl="https://github.com/curvenote/curvenote/blob/dev/packages/scms-core/src/components/ui/SubmissionVersionBadge.tsx#L89-L101"
        />
      </ComponentSection>
    </div>
  );
}
