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
  /** The look of the whole app: unset for the SCMS's own, `curvenote` for Curvenote's theme. */
  theme?: 'curvenote';
  splash?: string;
  showLoginLink?: boolean;
  poweredBy?: boolean;
  supportEmail?: string;
  signIn?: ClientSignInBranding;
};

/** How `/login` looks (`app.branding.signIn`). */
export type ClientSignInBranding = {
  /**
   * The design: `core` or `classic` from the base, or an id an extension supplies (such as
   * `basic`). Unset, the base picks (see `resolveSignInDesign`).
   */
  design?: string;
  /** Where the deployment's terms of service are, linked under the form. */
  termsUrl?: string;
  /** Where the deployment's privacy policy is, linked under the form. */
  privacyUrl?: string;
  /**
   * The deployment's own color, as `#rrggbb`, for sign-in designs that show one.
   */
  color?: string;
  /** Who made the splash image and what it shows, on the image. */
  splashCredit?: string;
  /** The logo over the splash image, drawn as it is. */
  imageLogo?: string;
  /** The logo over the sign-in form, when it isn't `logo`. */
  formLogo?: string;
  /** The logo over the sign-in form in dark mode. */
  formLogoDark?: string;
  /** The links on a design's rail; a section left out gets Curvenote's, an empty one hides. */
  rail?: {
    gettingStarted?: SignInRailLink[];
    whatsNew?: SignInRailLink[];
    support?: SignInRailLink[];
  };
};

/** A link on the sign-in page's rail. */
export type SignInRailLink = { title: string; url: string };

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
