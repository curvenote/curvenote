import { createContext, useContext, useMemo } from 'react';
import type { ClientSideSafeAuthOptions } from '../modules/auth/types.js';
import type { ClientSigninSignupConfig } from '../backend/signup/types.js';

export type ClientDeploymentBranding = {
  title?: string;
  subtitle?: string;
  description?: string;
  logo?: string;
  logoDark?: string;
  icon?: string;
  iconDark?: string;
  /** The main menu's look: light (the default) or a dark blue column. */
  primaryNav?: 'light' | 'dark';
  splash?: string;
  showLoginLink?: boolean;
  poweredBy?: boolean;
  supportEmail?: string;
};

export type WelcomeContent = {
  title?: string;
  tagline?: string;
  description?: string;
  showTasks?: boolean;
  videos?: WelcomeVideo[];
};

export type DashboardTaskSection = {
  title: string;
  categories: string[];
  /** Explicit task card order within this section (cross-category). Unlisted eligible tasks append after, sorted by id. */
  tasks?: string[];
};

export type DashboardTasksConfig = {
  enabled?: boolean;
  /** Built-in dashboard task ids to enable (e.g. automated-checks). */
  builtins?: string[];
  sections?: DashboardTaskSection[];
};

export type ClientDashboardConfig = {
  welcome?: WelcomeContent;
  tasks?: DashboardTasksConfig;
};

export type WelcomeVideo = {
  title?: string;
  url: string;
  thumbnail?: string;
};

export type ClientDeploymentNavigation = SimpleNavItemType[];

export type SimpleNavItemType = {
  name: string;
  label: string;
  icon: string;
  path: string;
  hidden?: boolean;
  end?: boolean;
  beta?: boolean;
  scopes?: string[];
  extension?: string;
};

export type NavigationHelpItem = {
  enabled: boolean;
  icon: string;
  scopes?: string[];
  properties: {
    label: string;
    prompt?: string;
    title?: string;
    description?: string;
    successMessage?: string;
  };
};

export type ClientStatusBarItem =
  | {
      name: string;
      type: 'mailto-link';
      position: 'left' | 'right';
      properties: {
        label: string;
        email: string;
        subject?: string;
        body?: string;
      };
    }
  | {
      name: string;
      type: 'request-help';
      position: 'left' | 'right';
      properties: {
        label: string;
        prompt?: string;
        title?: string;
        description?: string;
        successMessage?: string;
      };
    };

export type ClientDeploymentConfig = {
  name: string;
  editorApiUrl: string;
  renderServiceUrl: string | undefined;
  /** Base URL for work web-version previews (e.g. preview-theme on :3810). */
  workVersionPreviewUrl: string;
  authProviders: ClientSideSafeAuthOptions[];
  signupConfig?: ClientSigninSignupConfig;
  navigation: {
    items: ClientDeploymentNavigation;
    helpItem?: NavigationHelpItem;
  };
  dashboard?: ClientDashboardConfig;
  fbClientConfig?: string;
  /** Firebase Auth emulator URL; set only in development, when auth.firebase.emulator is. */
  fbAuthEmulatorUrl?: string;
  /** Links for the development bar (Mailpit, say); set only in development. */
  devLinks?: {
    label: string;
    url: string;
    /** Shown in a dialog before the link opens: a login, or how to start the tool. */
    note?: { text: string; fields: { label: string; value: string }[] };
  }[];
  /** PostHog browser settings; undefined when analytics is not configured. */
  posthog?: {
    projectToken: string;
    apiHost: string;
    app: string;
    environment?: string;
  };
  branding?: ClientDeploymentBranding;
  statusBar?: {
    reportProblem?: {
      email?: string;
      subject?: string;
    };
    items?: ClientStatusBarItem[];
  };
  strings?: {
    app?: {
      signupAdvice?: string;
      signupUrl?: string;
      signupUrlText?: string;
    };
  };
  buildInfo?: {
    version?: string;
  };
  extensions?: Record<
    string,
    {
      name: string;
      capabilities: string[];
    }
  >;
};

export type DeploymentContextType = { config: ClientDeploymentConfig };

const DeploymentContext = createContext<DeploymentContextType | undefined>(undefined);

export function DeploymentProvider({
  config,
  children,
}: {
  config: ClientDeploymentConfig;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ config }), [config]);

  return <DeploymentContext.Provider value={value}>{children}</DeploymentContext.Provider>;
}

export function useDeploymentConfig() {
  const context = useContext(DeploymentContext);
  if (context === undefined) {
    throw new Error('useDeploymentConfig must be used within a DeploymentConfigProvider');
  }
  return context.config;
}
