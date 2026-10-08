import type { SiteNavItem } from 'myst-config';
import type { ThemeRedirectsConfig } from './redirects.js';
import type { ThemeDesignConfig, ThemeFontsConfig } from './design.js';

export interface ArticleThemeConfig {
  /** @deprecated Not read by the current theme. */
  grid?: string;
  /** @deprecated Not read by the current theme. */
  header?: 'minimal' | 'default';
  /** @deprecated Not read by the current theme. */
  supportingDocuments?: boolean;
  /** @deprecated Not read by the current theme. */
  tableOfContents?: boolean;
  /** @deprecated Not read by the current theme. */
  documentOutline?: boolean;
  /** @deprecated Not read by the current theme. */
  hideKeywords?: boolean;
  /** @deprecated Not read by the current theme. */
  breadCrumbs?: boolean;
  /** @deprecated Not read by the current theme. */
  subject?: string;
  jupyter?: JupyterUIThemeConfig & JupyterFeatureConfig;
}

export interface JupyterFeatureConfig {
  enable?: boolean;
  binderUrlOverride?: string;
  mecaBundle?: boolean;
  dedicatedHub?: {
    url: string;
    title: string;
    description?: string;
    icon?: string;
    clientProxyUrl?: string;
    gitPullerTargetPath?: string;
  };
  allowLite?: boolean;
  openInServerRoot?: boolean;
}

export interface JupyterUIThemeConfig {
  notebookCompute?: boolean;
  figureCompute?: boolean;
  launchBinder?: boolean;
  errorTray?: boolean;
}

/** @deprecated Only used by the deprecated `JournalThemeConfig['landing']`. */
export interface CTA {
  url: string;
  label: string;
  icon?: string;
  classes?: string;
  openInNewTab?: boolean;
}

/** @deprecated Only used by the deprecated `JournalThemeConfig['landing']`. */
export interface HeroConfig {
  title?: string;
  kicker?: string;
  tagline?: string;
  description?: string;
  backgroundImage?: string;
  layout?: 'center' | 'left';
  boxed?: boolean;
  classes?: {
    heading?: string;
    kicker?: string;
    tagline?: string;
    description?: string;
    text?: string;
    background?: string;
    backgroundScreen?: string;
  };
  cta?: CTA | CTA[];
}

export type FontConfig = {
  name: string;
  src: string;
};

/**
 * @deprecated Prefer `SiteThemeConfig`. Its `fonts` and `styles` members are dead config —
 * nothing has ever read them.
 */
export interface JournalThemeConfig {
  /** @deprecated Not read by the current theme. Theme name or, if custom=true, the site.name. */
  name?: string;
  /** @deprecated Not read by the current theme. */
  title?: string;
  /** @deprecated Not read by the current theme. */
  custom?: boolean;
  /** @deprecated Not read by the current theme. True if the whole site is behind a login wall. */
  secure?: boolean;
  /** @deprecated Not read by the current theme. True if submission routes are available. */
  submission?: boolean;
  /** @deprecated Not read by the current theme. Use `SiteConfig['logo_url']`. */
  logo_url?: string;
  colors?: {
    primary?: string;
    secondary?: string;
  };
  /** @deprecated Never read. Use `SiteThemeConfig['fonts']` (`ThemeFontsConfig`). */
  fonts?: {
    one: FontConfig;
    two: FontConfig;
    three: FontConfig;
  };
  /** @deprecated Never read. */
  styles?: {
    body?: string;
    footer?: string;
    navitem?: string;
  };
  /** @deprecated Not read by the current theme. */
  listing?: {
    enable?: boolean;
    type: 'cards' | 'list';
    title?: string;
    metaTitle?: string;
  };
  /** @deprecated Not read by the current theme. Use `design`. */
  landing?: {
    grid?: string;
    floatingNav?: boolean;
    curvenoteTag?: boolean;
    curvenoteTagBgColor?: string;
    headerHeight?: number;
    hero?: HeroConfig;
    listing?: 'cards' | 'list';
    numListingItems?: number;
    listingTitle?: string;
    listingActionText?: string;
    contentTitle?: string;
    documentOutline?: boolean;
    styles?: {
      navitem?: string;
    };
  };
  footer?: {
    brandFooter?: 'curvenote' | 'curvenote-support' | 'curvenote-design' | 'stanford' | 'none';
    brandFooterText?: string;
  };
  header?: {
    brandHeader: 'none' | 'stanford' | 'stanford-red' | 'stanford-white' | 'stanford-black';
  };
  /** @deprecated Not read by the current theme. Use `design`. */
  content?: {
    grid?: string;
    navigationBanner?: boolean;
    supportingDocuments?: boolean;
    tableOfContents?: boolean;
    documentOutline?: boolean;
  };
  design?: ThemeDesignConfig;
  redirects?: ThemeRedirectsConfig;
  articles?: ArticleThemeConfig & {
    byKind?: Record<string, ArticleThemeConfig>;
  };
  login?: {
    illustrationUrl?: string;
    heading?: string;
    subheading?: string;
  };
  /** URL for the cookie banner "Learn more" link */
  privacy_url?: string;
  /** Custom cookie consent message (privacy link is appended separately) */
  cookie_banner_message?: string;
  jupyter?: JupyterUIThemeConfig & JupyterFeatureConfig;
  /** @deprecated Not read by the current theme. */
  defaults?: {
    subject?: string;
  };
  /** @deprecated Not read by the current theme. */
  manifest?: {
    nav?: SiteNavItem[];
  };
}

/**
 * Site theme configuration.
 *
 * The successor to `JournalThemeConfig`: same shape, with the never-read `fonts`
 * (`one`/`two`/`three` slots) replaced by the font config that supersedes it. The
 * deprecated `styles` member is kept because existing site fixtures still write it.
 * New site-wide theme options belong here rather than on the deprecated type.
 */
export type SiteThemeConfig = Omit<JournalThemeConfig, 'fonts'> & {
  /** Site fonts, one entry per semantic slot */
  fonts?: ThemeFontsConfig;
};
