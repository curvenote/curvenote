/**
 * Curvenote's brand, for email: its colors in light and dark, and its looks. A
 * look picks how the brand shows (a mark or the wordmark, a band of brand purple or ink, the
 * gradient bar), how the content sits (a card on a ground, or white to
 * the edges), its type, its button and its footer. Every look draws in both schemes.
 *
 * The colors are Curvenote's: brand purple #6d32ff, ink #2b1c31, off-white #efedec, and the
 * shapes' blue, pink, yellow and orange.
 */

export const BRAND_COLORS = {
  brand: '#6d32ff',
  ink: '#2b1c31',
  offWhite: '#efedec',
  paper: '#fbfaf8',
  lilac: '#f4f1fa',
  white: '#ffffff',
  blue: '#3b82f6',
  pink: '#e0446a',
  yellow: '#f5cc3a',
  orange: '#f08a3c',
} as const;

/** The brand's run of color, blue to yellow, as CSS (the image is for clients without it). */
export const BRAND_GRADIENT =
  'linear-gradient(90deg, #3b82f6 0%, #6d5bd0 25%, #e0446a 55%, #f08a3c 78%, #f5cc3a 100%)';

export type Scheme = 'light' | 'dark';

/** The colors an email is drawn in, for one scheme. */
export type Palette = {
  /** Behind the card. */
  page: string;
  /** The card the message is on. */
  card: string;
  text: string;
  heading: string;
  muted: string;
  border: string;
  /** A panel inside the card: the details, a quote. */
  panel: string;
  /** Brand purple, a step lighter in the dark. */
  brand: string;
  link: string;
  /** A band of ink, and the words on it. */
  band: string;
  bandText: string;
};

export const PALETTES: Record<Scheme, Palette> = {
  light: {
    page: '#f6f5f4',
    card: '#ffffff',
    text: '#3d3341',
    heading: '#2b1c31',
    muted: '#706676',
    border: '#e7e3ea',
    panel: '#f7f5f9',
    brand: '#6d32ff',
    link: '#6d32ff',
    band: '#2b1c31',
    bandText: '#ffffff',
  },
  dark: {
    page: '#141016',
    card: '#1c1720',
    text: '#d9d3de',
    heading: '#ffffff',
    muted: '#a39ba9',
    border: '#342c3a',
    panel: '#251f2a',
    brand: '#7c4dff',
    link: '#b59bff',
    band: '#0d0a0f',
    bandText: '#ffffff',
  },
};

export type Ground =
  /** White to the edges, no card. */
  | 'white'
  /** A white card on a light gray page. */
  | 'card'
  /** The brand's warm paper, to the edges. */
  | 'paper'
  /** A white card on lilac. */
  | 'lilac'
  /** A card with an ink border, on paper. */
  | 'framed';

export type Header =
  | 'mark'
  | 'wordmark'
  | 'wordmark-center'
  | 'mark-center'
  | 'band-brand'
  | 'band-ink'
  | 'product'
  /** A partner's logo, alone, at the top (white-labeled: theirs leads). */
  | 'partner'
  /** A partner's logo, larger, centered. */
  | 'partner-center'
  /** A partner's logo in color on a band of their tint. */
  | 'partner-tint'
  /** A partner's photograph with their logo on it, edge to edge. */
  | 'partner-banner'
  /** A band of the partner's deep color with their logo in white. */
  | 'partner-band';

export type Accent =
  | 'none'
  | 'gradient-top'
  | 'gradient-header'
  | 'gradient-footer'
  /** A hairline of the gradient right under the header, edge to edge. */
  | 'gradient-under'
  /** A partner's own colors as a bar along the card's top edge ({@link Partner.bar}). */
  | 'partner-bar'
  /** The same, as a hairline right under the header. */
  | 'partner-bar-under';
export type ButtonStyle = 'brand' | 'ink' | 'outline' | 'arrow' | 'yellow';
/** How the details are drawn: `labels` puts each label, small and bold, over its value. */
export type DetailsStyle = 'labels' | 'panel' | 'identifier' | 'list';
export type Footer =
  | 'quiet'
  | 'mark'
  | 'ink'
  /** The partner's small print, then “Example Portal runs on” and the wordmark. */
  | 'partner'
  /** The sign-in's rail: the partner's guides and support on gray, then the same credit. */
  | 'rail';

export type Eyebrow = 'none' | 'text' | 'shape' | 'yellow';

export type Look = {
  id: string;
  name: string;
  /** What it's like, in a line. */
  blurb: string;
  ground: Ground;
  header: Header;
  accent: Accent;
  button: ButtonStyle;
  headingSize: number;
  align: 'left' | 'center';
  details: DetailsStyle;
  footer: Footer;
  eyebrow: Eyebrow;
  width: number;
  /**
   * Whether the gradient moves (animated GIFs, at rest on their first
   * frame, which is all Outlook on Windows shows).
   */
  motion?: boolean;
};

/**
 * A white-label customer: the brand that leads in their emails, with Curvenote in a corner.
 * As an SCMS deployment's branding has it (a name, a logo, a color), plus what a look asks for.
 */
export type Partner = {
  id: string;
  /** What its product is called: “Example Portal”. */
  name: string;
  short: string;
  /** Its primary color, for the button and links, in light and dark. */
  accent: string;
  accentDark: string;
  /** Its dark ground, for a band. */
  deep: string;
  /** A light tint of the accent, for the rail; and the rail in the dark. */
  tint: string;
  tintDark: string;
  /** Its logo as PNG URLs, for light and dark grounds, and its width over its height. */
  logo: { light: string; dark: string; ratio: number };
  /** A photograph with the logo already on it, 1200 by 360 (no client lays text on images). */
  banner?: string;
  /** Their own colors as a bar, 1200 by 12. */
  bar?: string;
  domain: string;
  support: string;
  /** The rail's guides. */
  links: { label: string; href: string }[];
};

const base: Omit<Look, 'id' | 'name' | 'blurb'> = {
  ground: 'card',
  header: 'wordmark',
  accent: 'none',
  button: 'brand',
  headingSize: 24,
  align: 'left',
  details: 'labels',
  footer: 'quiet',
  eyebrow: 'none',
  width: 560,
};

const look = (l: Partial<Look> & Pick<Look, 'id' | 'name' | 'blurb'>): Look => ({
  ...base,
  ...l,
});

export const LOOKS: Look[] = [
  look({
    id: 'quiet',
    name: 'Quiet',
    blurb: 'The mark, a heading, one ink button. Nothing else asks for attention.',
    ground: 'white',
    header: 'mark',
    button: 'ink',
    width: 480,
    headingSize: 22,
    details: 'list',
  }),
  look({
    id: 'receipt',
    name: 'Receipt',
    blurb: 'A centered wordmark over a card, the details under small bold labels.',
    header: 'wordmark-center',
    align: 'center',
    details: 'labels',
    headingSize: 22,
  }),
  look({
    id: 'gradient-top',
    name: 'Gradient edge',
    blurb: 'The brand’s gradient along the card’s top edge; the rest is calm.',
    accent: 'gradient-top',
    header: 'wordmark',
    motion: true,
  }),
  look({
    id: 'brand-band',
    name: 'Brand band',
    blurb: 'A band of brand purple with the white wordmark: unmistakably Curvenote.',
    header: 'band-brand',
    headingSize: 28,
  }),
  look({
    id: 'ink-band',
    name: 'Ink band',
    blurb: 'An ink band and the white wordmark, with a yellow button for contrast.',
    header: 'band-ink',
    button: 'yellow',
    eyebrow: 'shape',
  }),
  look({
    id: 'paper',
    name: 'Paper',
    blurb: 'Warm paper to the edges, an outline button, the gradient closing the message.',
    ground: 'paper',
    header: 'mark',
    accent: 'gradient-footer',
    button: 'outline',
  }),
  look({
    id: 'lilac',
    name: 'Lilac',
    blurb: 'A white card on lilac, a shape beside the eyebrow.',
    ground: 'lilac',
    header: 'wordmark',
    eyebrow: 'shape',
    details: 'panel',
  }),
  look({
    id: 'centered',
    name: 'Centered',
    blurb: 'The mark centered over a big centered heading and one button.',
    ground: 'white',
    header: 'mark-center',
    align: 'center',
    headingSize: 30,
    details: 'panel',
  }),
  look({
    id: 'mono',
    name: 'Mono',
    blurb: 'Black and white, the identifier in monospace, an ink button.',
    ground: 'white',
    header: 'mark',
    button: 'ink',
    details: 'identifier',
    width: 520,
  }),
  look({
    id: 'note',
    name: 'Note',
    blurb: 'Reads like a note from a colleague: small wordmark, small heading, a link.',
    ground: 'white',
    header: 'wordmark',
    headingSize: 20,
    button: 'arrow',
    details: 'list',
    width: 520,
  }),
  look({
    id: 'ink-footer',
    name: 'Ink footer',
    blurb: 'A light message that ends on an ink band with the wordmark and links.',
    header: 'mark',
    footer: 'ink',
    ground: 'white',
    headingSize: 26,
  }),
  look({
    id: 'identifier',
    name: 'Big identifier',
    blurb: 'The gradient under the header, the identifier set large in its own box.',
    accent: 'gradient-header',
    header: 'wordmark',
    details: 'identifier',
  }),
  look({
    id: 'highlight',
    name: 'Highlight',
    blurb: 'A yellow eyebrow, an ink button: the website’s callout colors.',
    header: 'wordmark',
    eyebrow: 'yellow',
    button: 'ink',
    ground: 'paper',
  }),
  look({
    id: 'bulletin',
    name: 'Bulletin',
    blurb: 'Editorial: a wide column, an uppercase eyebrow, ruled sections.',
    width: 600,
    eyebrow: 'text',
    header: 'wordmark',
    headingSize: 30,
    details: 'labels',
    ground: 'white',
    accent: 'gradient-top',
  }),
  look({
    id: 'framed',
    name: 'Framed',
    blurb: 'A sharp ink frame on paper, as the brand’s grids are drawn.',
    ground: 'framed',
    header: 'wordmark',
    button: 'ink',
  }),
  look({
    id: 'studio',
    name: 'Product name',
    blurb: 'The mark and the product’s name.',
    header: 'product',
    headingSize: 28,
    button: 'brand',
    eyebrow: 'shape',
    details: 'panel',
  }),
];

/**
 * Looks for a white-label customer's emails: their brand leads, Curvenote's is
 * small and last, as on the SCMS's white-labeled sign-in. Each needs a {@link Partner}.
 */
export const PARTNER_LOOKS: Look[] = [
  look({
    id: 'partner-band',
    name: 'Deep band',
    blurb:
      'A band of their deep color with the logo in white, their colors as a hairline under it, and their guides and support on gray at the foot.',
    header: 'partner-band',
    accent: 'partner-bar-under',
    footer: 'rail',
  }),
  look({
    id: 'partner-classic',
    name: 'Classic',
    blurb: 'Their logo at the top, their color on the button, the details under small bold labels.',
    ground: 'white',
    header: 'partner',
    footer: 'partner',
    details: 'labels',
  }),
  look({
    id: 'partner-colors',
    name: 'Their colors',
    blurb: 'Their own colors as a bar along the top: their version of our gradient edge.',
    header: 'partner',
    accent: 'partner-bar',
    footer: 'partner',
  }),
  look({
    id: 'partner-banner',
    name: 'Photograph',
    blurb: 'Their photograph and logo edge to edge, as the sign-in’s image panel.',
    header: 'partner-banner',
    footer: 'partner',
    details: 'panel',
    width: 600,
  }),
  look({
    id: 'partner-tint',
    name: 'Tinted header',
    blurb: 'Their logo in color on a band of their light tint: softer than the deep band.',
    header: 'partner-tint',
    footer: 'partner',
    details: 'panel',
  }),
  look({
    id: 'partner-center',
    name: 'Centered',
    blurb: 'Their logo larger and centered over a centered heading and one button.',
    ground: 'white',
    header: 'partner-center',
    align: 'center',
    headingSize: 26,
    footer: 'partner',
    details: 'panel',
  }),
  look({
    id: 'partner-rail',
    name: 'Rail',
    blurb: 'Ends on the sign-in’s rail: their guides and support on gray.',
    ground: 'white',
    header: 'partner',
    footer: 'rail',
    details: 'list',
  }),
  look({
    id: 'partner-note',
    name: 'Note',
    blurb: 'Reads like a note from their team: a small logo, a small heading, plain details.',
    ground: 'white',
    header: 'partner',
    headingSize: 20,
    footer: 'partner',
    details: 'list',
    width: 520,
  }),
];

export const lookById = (id: string): Look =>
  [...LOOKS, ...PARTNER_LOOKS].find((l) => l.id === id) ?? LOOKS[0];
