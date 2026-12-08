// export type Image = {
//   url: string;
// };

export type DesignPresetName = 'landing' | 'article' | 'book';

export type DesignOptions = {
  preset?: DesignPresetName;
  // logo?: Image;
  // logo_dark?: Image;
  // favicon?: Image;
  /** Whether to use the app layout for single-page articles, 'app_if_multipage' will use the app layout if the project has multiple pages */
  layout?: 'article' | 'app' | 'app_if_multipage';
  // frontmatter_layout?: 'article' | 'blog';
  hide_outline?: boolean;
  // hide_top_nav?: boolean;
  /** Hide the table of contents sidebar: the page uses the `article` layout, whatever `layout` says */
  hide_toc?: boolean;
  hide_footer_links?: boolean;
  /** Whether to hide the title block, 'hero' will hide the title block if the content includes a hero section */
  hide_title_block?: boolean | 'hero';
  /** Whether to hide the banner */
  hide_banner?: boolean;
  /**
   * How the banner is rendered. `inset` (the default) shows the banner as a full-width
   * parallax image behind the top of the title block; `inline` places the banner in the
   * article flow, between the authors list and the abstract, sized to the body column.
   */
  banner_style?: 'inset' | 'inline';
  /** Credit line rendered below the banner when `banner_style` is `inline`. */
  banner_attribution?: string;
  /**
   * Column grid used for the article content. `default` offsets the body to the left of the
   * page to leave room for the margin column; `center` centers the body with symmetric margins
   * either side; `left` pins the body to the left edge with a wide margin column. Only applies
   * to the `article` layout — the `app` layout always uses the sidebar grid.
   */
  content_grid?: 'default' | 'center' | 'left';
  /** Center the site logo in the header nav bar rather than aligning it to the left. */
  center_nav_logo?: boolean;
  /**
   * UNSTABLE — render the hard-coded call-to-action buttons above the title
   * block. A string additionally sets where the "Back" button on the article's main page links,
   * as a URL template in which `{slug}` is replaced with the article's slug.
   */
  unstable_dhr_cta_buttons?: boolean | string;
  /** Whether to hide the article bar */
  hide_article_bar?: boolean;
  /** Whether to hide the authors list */
  hide_authors_list?: boolean;
  /** Whether to hide the abstract */
  hide_abstract?: boolean;
  hide_search?: boolean;
  // disable_search?: boolean;
  hide_downloads?: boolean;
  /** Whether to hide the Exports submenu in article actions. Defaults to `false` (exports are shown when available). */
  hide_exports?: boolean;
  /**
   * When true, render download/export items as plain anchor links (`<a href download target="_blank">`)
   * instead of fetching the resource and triggering a blob download in the browser. Useful when
   * download URLs are on a different origin without permissive CORS headers, since the browser
   * handles cross-origin downloads natively for direct link navigation. Defaults to `false`.
   */
  link_downloads?: boolean;
  /**
   * Show the non-PDF downloads as individual labelled buttons in the article bar, alongside the
   * dedicated PDF button. `true` shows a button for every download; a number caps how many are
   * shown, in the order they appear (project downloads first, then page downloads). All downloads
   * remain available from the Downloads submenu in the article actions menu regardless of this
   * setting, and the buttons are hidden on small screens. Defaults to `false`.
   */
  article_bar_downloads?: boolean | number;
  /**
   * When true (the default), the article-bar PDF button links to the "nice" rewritten URL
   * (`{baseurl}.pdf`) rather than the raw download URL the server provided. Set to `false` to
   * always use the server-provided download URL. This is useful in environments such as theme
   * previews where the `{baseurl}.pdf` endpoint does not exist and would otherwise resolve to the
   * route's JSON loader data instead of the PDF. Defaults to `true`.
   */
  nice_pdf_links?: boolean;
  /**
   * How many levels deep the document outline goes, counted from the shallowest heading in the
   * document rather than from `h1` — `1` lists only the top level of headings (normally the
   * `h2`s, since the `h1` is the article title). Overrides the default each layout asks for.
   * `0` hides the outline entirely. Defaults to `2`.
   */
  outline_maxdepth?: number;
  /** Whether to hide all backmatter components */
  hide_backmatter?: boolean;
  /**
   * Whether to leave the rendered backmatter sections (references, footnotes, license, …) out of
   * the document outline. They are listed by default, as a group below the document headings.
   */
  hide_outline_backmatter?: boolean;
  /** Whether to hide the abbreviation list */
  hide_abbreviation_list?: boolean | number;
  /** Whether to hide the bibliography */
  hide_bibliography?: boolean | number;
  /** Whether to hide the acknowledgements */
  hide_acknowledgements?: boolean;
  /** Whether to hide the data availability */
  hide_data_availability?: boolean;
  /** Whether to hide the license description */
  hide_license_description?: boolean;
  /** Whether to hide the footnotes */
  hide_footnotes?: boolean;
  /** Whether to hide the keywords list. Hidden by default; set explicitly to `false` to opt in. */
  hide_keywords?: boolean;
  /** Whether to hide the entire social share submenu in article actions */
  hide_social_shares?: boolean;
  /** Whether to hide the Bluesky share option */
  hide_social_share_bluesky?: boolean;
  /** Whether to hide the Semble share option */
  hide_social_share_semble?: boolean;
  /** Whether to hide the LinkedIn share option */
  hide_social_share_linkedin?: boolean;
  /** Whether to hide the X (Twitter) share option */
  hide_social_share_x?: boolean;
  /** Whether to hide the Email share option */
  hide_social_share_email?: boolean;
  /** Whether to hide the "Powered by Curvenote" link in the sidebar footer. Defaults to `false` (the link is shown). */
  hide_powered_by?: boolean;
  /** Whether to hide the app sidebar footer (powered-by link and theme toggle). Defaults to `false`. */
  hide_sidebar_footer?: boolean;
  /**
   * When true, hide the light/dark theme toggle in the site header nav.
   * Hidden by default; set to `false` to show the toggle.
   */
  hide_theme_toggle_site_header?: boolean;
  /**
   * Show figures in the figure viewer (Curvenote Figure): panels laid out with `:layout:`, a
   * figure on its print image, code and data buttons, full screen, and interactive panels that
   * load when opened. Defaults to `false`: figures render as plain figures, panels stacked. Set in a
   * site's SCMS design, not in a `myst.yml`.
   */
  figure_viewer?: boolean;
  /** Break out containers (figures, tables, etc.) from the main content area so that their margins overhang the main content area. Defaults to `false`. */
  breakout_containers?: boolean;
  /** Whether to hide the site footer. Defaults to `false`. */
  hide_site_footer?: boolean;
};

export type DesignPresetConfig = {
  preset?: DesignPresetName;
  base?: DesignOptions;
  index?: DesignOptions; // Configuration for index pages
  page?: DesignOptions; // Configuration for other pages
};

/** Design config keyed by submission kind, with reserved `$base` and `$landing` entries. */
export type ThemeDesignConfig = {
  /** Applied to every page/kind before kind-specific design config. */
  $base?: DesignPresetConfig;
  $landing?: DesignPresetConfig;
} & Record<string, DesignPresetConfig | undefined>;

/** One `@font-face` for a self-hosted family. */
export type FontFace = {
  /** Absolute URL to the file; prefer `.woff2` */
  src: string;
  /** `400`, or a range like `"100 900"` for a variable font */
  weight?: number | `${number} ${number}`;
  style?: 'normal' | 'italic';
  /**
   * Metric overrides applied to the *fallback* while the webfont loads, to stop the page
   * reflowing when it swaps in. Generated from the font's own metrics.
   */
  sizeAdjust?: string;
  ascentOverride?: string;
  descentOverride?: string;
  lineGapOverride?: string;
};

/** One font slot: which family to use, and where it comes from. */
export type FontSlot = {
  /** CSS family name, or the Google Fonts family name */
  family: string;
  /**
   * `custom` self-hosts the files in `faces`; `google` loads from Google Fonts; `stack`
   * uses `family` as a plain CSS font stack with nothing to download. Inferred from
   * whether `faces` is set when omitted.
   */
  source?: 'custom' | 'google' | 'stack';
  /** `source: 'custom'` — the files to load */
  faces?: FontFace[];
  /** `source: 'google'` — weights to request; `'100..900'` asks for a variable font's whole axis */
  weights?: (number | `${number}..${number}`)[];
  /** `source: 'google'` — also request the italic axis */
  italic?: boolean;
  /** Appended after `family` in the CSS stack */
  fallback?: string;
  /** `font-display`, defaults to `swap` */
  display?: 'swap' | 'block' | 'optional' | 'fallback';
};

/**
 * Site fonts, one entry per semantic slot. Each maps to a `--font-*` custom property that
 * `@curvenote/styles` and the `.prose` config read.
 *
 * UI chrome deliberately has no slot — it stays on the system stack so the interface looks
 * native and costs no bytes.
 */
export type ThemeFontsConfig = {
  /** h1–h6 and the title block */
  heading?: FontSlot;
  /** Body text; also the default for `heading` and `small` when they are not set */
  body?: FontSlot;
  /** Footnotes, captions, backmatter, outline */
  small?: FontSlot;
  /** Code blocks and inline code */
  mono?: FontSlot;
};
