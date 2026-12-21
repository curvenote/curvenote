import type { CSSProperties, ReactNode } from 'react';
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from '@react-email/components';
import type { EmailStyles } from '../render.js';
import { BRAND_COLORS, PALETTES, type Look, type Partner, type Scheme } from './looks.js';

/** A line of the message's details: a DOI, a title, a date. */
export type Detail = {
  label: string;
  value: string;
  href?: string;
  /** Set in monospace: an identifier. */
  mono?: boolean;
  /** The one the message is about, set large where the look has room for it. */
  primary?: boolean;
  /** A code to type in (a sign-in code): set large and spaced in a box of its own, in every look. */
  code?: boolean;
};

/**
 * A part of the message beyond its words: a comment quoted, a digest's items, a receipt's lines,
 * a person signing it off.
 */
export type Block =
  | {
      type: 'quote';
      author: string;
      context?: string;
      text: string;
      href?: string;
      action?: string;
    }
  | {
      type: 'items';
      items: { title: string; text: string; href?: string; link?: string; meta?: string }[];
    }
  | {
      type: 'lines';
      rows: { label: string; amount: string }[];
      total?: { label: string; amount: string };
    }
  | { type: 'signoff'; name: string; role?: string };

export type BrandEmailProps = {
  look: Look;
  /**
   * `light` or `dark` draws that scheme only; `auto` draws light inline and switches to dark
   * where the client supports `prefers-color-scheme` (Apple Mail, iOS, Outlook for Mac).
   */
  scheme?: Scheme | 'auto';
  /** Where the brand's images are served: `<site>/email`, with `brand/`. */
  assets: string;
  /** The line an inbox shows after the subject. */
  preview: string;
  /**
   * The subject, as the document's `<title>`, which screen readers and some clients read first;
   * the heading when not given.
   */
  subject?: string;
  eyebrow?: string;
  heading: string;
  /** The message: usually {@link EmailContent} with {@link brandContentStyles}. */
  children?: ReactNode;
  details?: Detail[];
  cta?: { label: string; href: string };
  /** Small print under the button: how long a link lasts, what to do if it wasn't you. */
  footnote?: ReactNode;
  /** Why they got it, and how to stop. */
  footer?: {
    reason?: string;
    // Labeled “Unsubscribe” when `preferences` is given, “Email preferences” otherwise.
    unsubscribe?: string;
    preferences?: string;
    address?: string;
  };
  /** The product, for the `product` header. */
  product?: string;
  /** Blocks after the message's words: see {@link Block}. */
  blocks?: Block[];
  /** A white-label customer, for the partner looks: their brand leads. */
  partner?: Partner;
  /** A moving gradient; the look's own setting when not given. */
  motion?: boolean;
  /** The getting started and support links; a partner's own when not given. */
  guides?: Guides;
  /** Show {@link guides} on gray at the foot; the look's own setting (its rail) when not given. */
  links?: boolean;
};

/** Links for someone new: a few guides, and where to get help. */
export type Guides = {
  links: { label: string; href: string }[];
  support: { label: string; href: string };
};

/**
 * Every email is set in the reader's own system fonts, never the brand's: they're on every
 * device, need no download, and read the same in every client, dark mode and screen reader.
 */
const SYSTEM =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

/** Every color one scheme of a look is drawn in. */
type Paint = {
  page: string;
  card: string;
  frame: string;
  panel: string;
  border: string;
  heading: string;
  text: string;
  muted: string;
  link: string;
  brand: string;
  band: string;
  bandText: string;
  btnBg: string;
  btnText: string;
  btnBorder: string;
};

/**
 * A partner's emails are drawn in neutrals, not Curvenote's purple-tinted ink and darks, so
 * only their own color shows.
 */
const PARTNER_PALETTES: Record<Scheme, typeof PALETTES.light> = {
  light: {
    ...PALETTES.light,
    page: '#f4f5f5',
    text: '#3a4042',
    heading: '#16191a',
    muted: '#666d6f',
    border: '#e3e6e7',
    panel: '#f5f7f7',
  },
  dark: {
    ...PALETTES.dark,
    page: '#0f1314',
    card: '#151b1c',
    text: '#d3dadb',
    heading: '#ffffff',
    muted: '#97a1a3',
    border: '#283234',
    panel: '#1b2324',
  },
};

/** The WCAG contrast ratio of two `#rrggbb` colors, from 1 to 21. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [red, green, blue] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

function paint(look: Look, scheme: Scheme, partner?: Partner): Paint {
  const p = (partner ? PARTNER_PALETTES : PALETTES)[scheme];
  const dark = scheme === 'dark';
  const grounds: Record<Look['ground'], [string, string]> = dark
    ? {
        white: [p.page, p.page],
        card: [p.page, p.card],
        paper: partner ? [p.page, p.page] : ['#17121a', '#17121a'],
        lilac: partner ? [p.page, p.card] : ['#1d1626', p.card],
        framed: [p.page, p.card],
      }
    : {
        white: ['#ffffff', '#ffffff'],
        card: [p.page, p.card],
        paper: [BRAND_COLORS.paper, BRAND_COLORS.paper],
        lilac: [BRAND_COLORS.lilac, '#ffffff'],
        framed: [BRAND_COLORS.paper, '#ffffff'],
      };
  const [page, card] = grounds[look.ground];
  const button: Record<Look['button'], [string, string, string]> = {
    brand: [p.brand, '#ffffff', p.brand],
    ink: dark
      ? ['#ffffff', partner ? '#16191a' : BRAND_COLORS.ink, '#ffffff']
      : [p.heading, '#ffffff', p.heading],
    outline: [card, p.heading, p.heading],
    arrow: [card, p.link, card],
    yellow: [BRAND_COLORS.yellow, BRAND_COLORS.ink, BRAND_COLORS.yellow],
  };
  if (partner) {
    const accent = dark ? partner.accentDark : partner.accent;
    // White on their color where it reads (4.5:1), their deep color where it doesn't.
    button.brand = [accent, contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : partner.deep, accent];
  }
  const [btnBg, btnText, btnBorder] = button[look.button];
  const accent = partner ? (dark ? partner.accentDark : partner.accent) : undefined;
  return {
    page,
    card,
    frame:
      look.ground === 'framed'
        ? p.heading
        : look.ground === 'card' || look.ground === 'lilac'
          ? p.border
          : card,
    panel: look.ground === 'paper' && !dark ? '#f3f0ec' : p.panel,
    border: p.border,
    heading: p.heading,
    text: p.text,
    muted: p.muted,
    link: accent ?? p.link,
    brand: accent ?? p.brand,
    band: partner ? partner.deep : p.band,
    bandText: p.bandText,
    btnBg,
    btnText,
    btnBorder,
  };
}

/**
 * The dark scheme as a stylesheet, for `auto`: each painted element carries a class, and these
 * rules repaint it where the client asks for dark. `!important` wins over the inline light.
 */
function darkCss(d: Paint): string {
  const rules = [
    // React Email's Body copies its style onto a cell of its own, which carries no class.
    `.cn-page,.cn-page>table>tbody>tr>td{background-color:${d.page}!important}`,
    `.cn-card{background-color:${d.card}!important;border-color:${d.frame}!important}`,
    `.cn-panel{background-color:${d.panel}!important;border-color:${d.border}!important}`,
    `.cn-border{border-color:${d.border}!important}`,
    `.cn-heading{color:${d.heading}!important}`,
    `.cn-text,.cn-content p,.cn-content li,.cn-content ul,.cn-content ol{color:${d.text}!important}`,
    `.cn-content h1,.cn-content h2,.cn-content h3,.cn-content strong{color:${d.heading}!important}`,
    `.cn-muted{color:${d.muted}!important}`,
    `.cn-link,.cn-content a{color:${d.link}!important}`,
    `.cn-btn{background-color:${d.btnBg}!important;color:${d.btnText}!important;border-color:${d.btnBorder}!important}`,
    `.cn-band{background-color:${d.band}!important}`,
    `.cn-light{display:none!important}`,
    `.cn-dark{display:inline-block!important;max-height:none!important;overflow:visible!important}`,
  ];
  return `@media (prefers-color-scheme: dark){${rules.join('')}}`;
}

/** The body's text, in a look's type and a scheme's colors, for {@link EmailContent}. */
export function brandContentStyles(
  look: Look,
  scheme: Scheme = 'light',
  partner?: Partner,
): Partial<EmailStyles> {
  const c = paint(look, scheme, partner);
  const size = 16;
  const line = '26px';
  return {
    paragraph: { fontSize: size, lineHeight: line, color: c.text, margin: '0 0 16px' },
    heading2: { fontSize: 18, lineHeight: '26px', color: c.heading, margin: '24px 0 8px' },
    heading3: { fontSize: 16, lineHeight: '24px', color: c.heading, margin: '20px 0 8px' },
    link: { color: c.link, textDecoration: 'underline' },
    list: { fontSize: size, lineHeight: line, color: c.text, margin: '0 0 16px', paddingLeft: 22 },
    quote: {
      borderLeft: `3px solid ${c.brand}`,
      paddingLeft: 16,
      margin: '0 0 16px',
      color: c.text,
    },
    caption: { fontSize: 13, lineHeight: '20px', color: c.muted, margin: '8px 0 0' },
    rule: { borderColor: c.border, margin: '24px 0' },
    image: { display: 'block', maxWidth: '100%', height: 'auto', border: `1px solid ${c.border}` },
  };
}

/**
 * A Curvenote email in one of the {@link LOOKS}: the brand at the top, an eyebrow and a heading,
 * the message, its details, one button, small print and a footer. Sharp corners throughout,
 * as everything the brand draws. Images are PNGs (no client draws SVG reliably).
 */
export function BrandEmail({
  look,
  scheme = 'auto',
  assets,
  preview,
  subject,
  eyebrow,
  heading,
  children,
  details,
  cta,
  footnote,
  footer,
  product = 'Studio',
  blocks,
  partner,
  motion = look.motion ?? false,
  guides: givenGuides,
  links,
}: BrandEmailProps) {
  const drawn: Scheme = scheme === 'dark' ? 'dark' : 'light';
  const c = paint(look, drawn, partner);
  // A brand image by name (PNG unless it says otherwise), or a partner's by its URL.
  const img = (name: string) =>
    name.includes('/') ? name : `${assets}/brand/${name}${name.includes('.') ? '' : '.png'}`;
  const pad = look.width <= 500 ? 28 : 36;
  const center = look.align === 'center';
  const bodyFont = SYSTEM;
  const headingFont = SYSTEM;

  /**
   * An image with a light and a dark version: one, when the scheme is fixed; both for `auto`,
   * the dark one hidden until the stylesheet shows it.
   */
  const Swap = ({
    light,
    dark,
    width,
    height,
    alt,
    style,
  }: {
    light: string;
    dark: string;
    width: number;
    height: number;
    alt: string;
    style?: CSSProperties;
  }) => {
    const s: CSSProperties = { display: 'inline-block', border: 0, ...style };
    if (scheme !== 'auto' || light === dark) {
      return (
        <Img
          src={img(drawn === 'dark' ? dark : light)}
          width={width}
          height={height}
          alt={alt}
          style={s}
        />
      );
    }
    return (
      <>
        <Img
          className="cn-light"
          src={img(light)}
          width={width}
          height={height}
          alt={alt}
          style={s}
        />
        <Img
          className="cn-dark"
          src={img(dark)}
          width={width}
          height={height}
          alt={alt}
          style={
            {
              ...s,
              display: 'none',
              maxHeight: 0,
              overflow: 'hidden',
              msoHide: 'all',
            } as CSSProperties
          }
        />
      </>
    );
  };

  const wordmark = (w = 140) => (
    <Swap
      light="wordmark-ink"
      dark="wordmark-white"
      width={w}
      height={Math.round(w / 5.86)}
      alt="Curvenote"
    />
  );

  const gradient = (
    <Img
      src={img(motion ? 'gradient.gif' : 'gradient')}
      width={look.width}
      height={6}
      alt=""
      style={{ display: 'block', width: '100%', height: 6, border: 0 }}
    />
  );

  // A partner's own colors as a bar.
  const partnerBar = partner?.bar ? (
    <Img
      src={partner.bar}
      width={look.width}
      height={6}
      alt=""
      style={{ display: 'block', width: '100%', height: 6, border: 0 }}
    />
  ) : null;

  const header = (() => {
    const top: CSSProperties = { padding: `${pad}px ${pad}px 4px` };
    switch (look.header) {
      case 'mark':
        return (
          <Section style={top}>
            <Swap light="mark-brand" dark="mark-lilac" width={28} height={28} alt="Curvenote" />
          </Section>
        );
      case 'mark-center':
        return (
          <Section style={{ ...top, textAlign: 'center', paddingTop: pad + 8 }}>
            <Swap light="mark-brand" dark="mark-lilac" width={40} height={40} alt="Curvenote" />
          </Section>
        );
      case 'wordmark':
        return <Section style={top}>{wordmark()}</Section>;
      case 'wordmark-center':
        return (
          <Section
            className="cn-border"
            style={{
              padding: `${pad - 8}px ${pad}px`,
              textAlign: 'center',
              borderBottom: `1px solid ${c.border}`,
            }}
          >
            {wordmark(128)}
          </Section>
        );
      case 'band-brand':
        return (
          <Section style={{ backgroundColor: c.brand, padding: `28px ${pad}px` }}>
            <Img src={img('wordmark-white')} width={140} height={24} alt="Curvenote" />
          </Section>
        );
      case 'band-ink':
        return (
          <Section
            className="cn-band"
            style={{ backgroundColor: c.band, padding: `28px ${pad}px` }}
          >
            <Img src={img('wordmark-white')} width={140} height={24} alt="Curvenote" />
          </Section>
        );
      case 'partner':
      case 'partner-center':
      case 'partner-tint': {
        if (!partner) return <Section style={top}>{wordmark()}</Section>;
        const h = look.header === 'partner-center' ? 40 : 32;
        const tinted = look.header === 'partner-tint';
        const logo = (
          <Swap
            light={partner.logo.light}
            dark={partner.logo.dark}
            width={Math.round(h * partner.logo.ratio)}
            height={h}
            alt={partner.short}
            style={{ verticalAlign: 'middle' }}
          />
        );
        if (tinted) {
          return (
            <Section
              className="cn-band"
              style={{
                backgroundColor: drawn === 'dark' ? partner.tintDark : partner.tint,
                padding: `28px ${pad}px`,
              }}
            >
              {logo}
            </Section>
          );
        }
        if (look.header === 'partner-center') {
          return (
            <Section style={{ ...top, textAlign: 'center', paddingTop: pad + 8 }}>{logo}</Section>
          );
        }
        return <Section style={top}>{logo}</Section>;
      }
      case 'partner-banner':
        if (!partner?.banner) return null;
        return (
          <Section>
            <Img
              src={partner.banner}
              width={look.width}
              height={Math.round((look.width * 360) / 1200)}
              alt={partner.name}
              style={{ display: 'block', width: '100%', height: 'auto', border: 0 }}
            />
          </Section>
        );
      case 'partner-band':
        if (!partner) return null;
        return (
          <Section style={{ backgroundColor: partner.deep, padding: `30px ${pad}px` }}>
            <Img
              src={partner.logo.dark}
              width={Math.round(30 * partner.logo.ratio)}
              height={30}
              alt={partner.short}
            />
          </Section>
        );
      case 'product':
        return (
          <Section style={top}>
            <Text
              className="cn-heading"
              style={{
                margin: 0,
                fontFamily: SYSTEM,
                fontWeight: 700,
                fontSize: 20,
                lineHeight: '28px',
                color: c.heading,
              }}
            >
              <Swap
                light="mark-brand"
                dark="mark-lilac"
                width={24}
                height={24}
                alt=""
                style={{ verticalAlign: '-5px', marginRight: 10 }}
              />
              Curvenote{' '}
              <span className="cn-muted" style={{ color: c.muted }}>
                {product}
              </span>
            </Text>
          </Section>
        );
    }
  })();

  const eyebrowEl = (() => {
    if (!eyebrow || look.eyebrow === 'none') return null;
    const s: CSSProperties = {
      margin: '24px 0 0',
      fontSize: 12,
      lineHeight: '16px',
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      fontWeight: 600,
      fontFamily: bodyFont,
    };
    if (look.eyebrow === 'yellow') {
      return (
        <Text style={s}>
          <span
            style={{
              backgroundColor: BRAND_COLORS.yellow,
              color: BRAND_COLORS.ink,
              padding: '3px 8px',
            }}
          >
            {eyebrow}
          </span>
        </Text>
      );
    }
    return (
      <Text className="cn-muted" style={{ ...s, color: c.muted }}>
        {look.eyebrow === 'shape' ? (
          <span
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              backgroundColor: BRAND_COLORS.pink,
              marginRight: 8,
              verticalAlign: '1px',
            }}
          />
        ) : null}
        {eyebrow}
      </Text>
    );
  })();

  const codes = (details ?? []).filter((d) => d.code);
  // A code to type in, under the button: its label as the words that ask for it (“Or enter
  // this code:”), then the code, large and spaced, in no box.
  const codeEl = codes.length ? (
    <Section style={{ margin: '0 0 24px', textAlign: look.align }}>
      {codes.map((d, i) => [
        <Text
          key={`l${i}`}
          className="cn-text"
          style={{ margin: i ? '16px 0 0' : 0, fontSize: 16, lineHeight: '26px', color: c.text }}
        >
          {d.label}
        </Text>,
        <Text
          key={i}
          className="cn-heading"
          style={{
            margin: '4px 0 0',
            fontFamily: MONO,
            fontSize: 36,
            lineHeight: '44px',
            fontWeight: 700,
            letterSpacing: '0.18em',
            color: c.heading,
          }}
        >
          {d.value}
        </Text>,
      ])}
    </Section>
  ) : null;

  const detailsEl = (() => {
    const list = (details ?? []).filter((d) => !d.code);
    if (!list.length) return null;
    const value = (d: Detail, style: CSSProperties) =>
      d.href ? (
        <Link
          className="cn-link"
          href={d.href}
          style={{ ...style, color: c.link, textDecoration: 'none' }}
        >
          {d.value}
        </Link>
      ) : (
        <span className="cn-heading" style={{ ...style, color: c.heading }}>
          {d.value}
        </span>
      );
    const font = (d: Detail) => (d.mono ? MONO : bodyFont);
    // A label as an eyebrow: small, bold and spaced, on its own line over its value.
    const labelStyle: CSSProperties = {
      display: 'block',
      marginBottom: 2,
      fontSize: 11,
      lineHeight: '16px',
      fontWeight: 700,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
    };
    switch (look.details) {
      case 'labels':
        return (
          <Section style={{ margin: '8px 0 24px', textAlign: center ? 'center' : 'left' }}>
            {list.map((d, i) => (
              <Text
                key={i}
                style={{ margin: i ? '16px 0 0' : 0, fontSize: 15, lineHeight: '22px' }}
              >
                <span className="cn-muted" style={{ ...labelStyle, color: c.muted }}>
                  {d.label}
                </span>
                {value(d, {
                  fontFamily: font(d),
                  fontSize: d.mono ? 14 : 15,
                  fontWeight: d.primary ? 700 : 400,
                })}
              </Text>
            ))}
          </Section>
        );
      case 'panel':
        return (
          <Section
            className="cn-panel"
            style={{
              backgroundColor: c.panel,
              border: `1px solid ${c.border}`,
              padding: '16px 20px',
              margin: '8px 0 24px',
              textAlign: 'left',
            }}
          >
            {list.map((d, i) => (
              <Text
                key={i}
                style={{ margin: i ? '12px 0 0' : 0, fontSize: 14, lineHeight: '20px' }}
              >
                <span className="cn-muted" style={{ ...labelStyle, color: c.muted }}>
                  {d.label}
                </span>
                {value(d, { fontFamily: font(d), fontSize: d.mono ? 13 : 14 })}
              </Text>
            ))}
          </Section>
        );
      case 'identifier': {
        const [first, ...rest] = [
          ...list.filter((d) => d.primary),
          ...list.filter((d) => !d.primary),
        ];
        return (
          <Section style={{ margin: '8px 0 24px', textAlign: 'left' }}>
            <Section
              className="cn-panel"
              style={{
                backgroundColor: c.panel,
                border: `1px solid ${c.border}`,
                padding: '18px 20px',
              }}
            >
              <Text className="cn-muted" style={{ ...labelStyle, margin: 0, color: c.muted }}>
                {first.label}
              </Text>
              <Text style={{ margin: '4px 0 0', fontSize: 20, lineHeight: '28px' }}>
                {value(first, {
                  fontFamily: first.mono ? MONO : headingFont,
                  fontSize: first.mono ? 18 : 20,
                })}
              </Text>
            </Section>
            {rest.map((d, i) => (
              <Text
                key={i}
                className="cn-muted"
                style={{ margin: '10px 0 0', fontSize: 13, color: c.muted }}
              >
                {d.label}: {value(d, { fontFamily: font(d), fontSize: 13 })}
              </Text>
            ))}
          </Section>
        );
      }
      case 'list':
        return (
          <Section style={{ margin: '0 0 24px', textAlign: center ? 'center' : 'left' }}>
            {list.map((d, i) => (
              <Text
                key={i}
                className="cn-muted"
                style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: c.muted }}
              >
                {d.label} · {value(d, { fontFamily: font(d), fontSize: d.mono ? 13 : 14 })}
              </Text>
            ))}
          </Section>
        );
    }
  })();

  const ctaEl = (() => {
    if (!cta) return null;
    if (look.button === 'arrow') {
      return (
        <Text style={{ margin: '4px 0 24px', textAlign: center ? 'center' : 'left' }}>
          <Link
            className="cn-link"
            href={cta.href}
            style={{
              fontFamily: SYSTEM,
              fontSize: 17,
              fontWeight: 600,
              color: c.link,
              textDecoration: 'none',
            }}
          >
            {cta.label} →
          </Link>
        </Text>
      );
    }
    return (
      <Section style={{ margin: '4px 0 24px', textAlign: center ? 'center' : 'left' }}>
        <Button
          className="cn-btn"
          href={cta.href}
          style={{
            backgroundColor: c.btnBg,
            color: c.btnText,
            border: `1.5px solid ${c.btnBorder}`,
            padding: '12px 22px',
            fontSize: 15,
            lineHeight: '20px',
            fontWeight: 600,
            fontFamily: bodyFont,
            textDecoration: 'none',
          }}
        >
          {cta.label}
        </Button>
      </Section>
    );
  })();

  const blockEls = (blocks ?? []).map((b, i) => {
    switch (b.type) {
      case 'quote':
        return (
          <Section
            key={i}
            className="cn-panel"
            style={{
              backgroundColor: c.panel,
              borderLeft: `3px solid ${c.brand}`,
              padding: '14px 18px',
              margin: '0 0 20px',
              textAlign: 'left',
            }}
          >
            <Text className="cn-muted" style={{ margin: 0, fontSize: 13, color: c.muted }}>
              <strong className="cn-heading" style={{ color: c.heading }}>
                {b.author}
              </strong>
              {b.context ? <> · {b.context}</> : null}
            </Text>
            <Text
              className="cn-text"
              style={{ margin: '6px 0 0', fontSize: 15, lineHeight: '23px', color: c.text }}
            >
              {b.text}
            </Text>
            {b.href ? (
              <Text style={{ margin: '8px 0 0', fontSize: 14 }}>
                <Link className="cn-link" href={b.href} style={{ color: c.link }}>
                  {b.action ?? 'Reply'}
                </Link>
              </Text>
            ) : null}
          </Section>
        );
      case 'items':
        return (
          <Section key={i} style={{ margin: '0 0 20px', textAlign: 'left' }}>
            {b.items.map((it, j) => (
              <Section
                key={j}
                className="cn-border"
                style={{ borderTop: `1px solid ${c.border}`, padding: '14px 0' }}
              >
                {it.meta ? (
                  <Text
                    className="cn-muted"
                    style={{
                      margin: 0,
                      fontSize: 11,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: c.muted,
                    }}
                  >
                    {it.meta}
                  </Text>
                ) : null}
                <Text
                  className="cn-heading"
                  style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 700, color: c.heading }}
                >
                  {it.title}
                </Text>
                <Text
                  className="cn-text"
                  style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '21px', color: c.text }}
                >
                  {it.text}
                  {it.href ? (
                    <>
                      {' '}
                      <Link className="cn-link" href={it.href} style={{ color: c.link }}>
                        {it.link ?? 'Open'}
                      </Link>
                    </>
                  ) : null}
                </Text>
              </Section>
            ))}
          </Section>
        );
      case 'lines':
        return (
          <Section key={i} style={{ margin: '0 0 20px', textAlign: 'left' }}>
            {b.rows.map((r, j) => (
              <Row key={j} className="cn-border" style={{ borderTop: `1px solid ${c.border}` }}>
                <Column
                  className="cn-text"
                  style={{ padding: '9px 0', fontSize: 14, color: c.text }}
                >
                  {r.label}
                </Column>
                <Column
                  className="cn-text"
                  style={{
                    padding: '9px 0',
                    fontSize: 14,
                    color: c.text,
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {r.amount}
                </Column>
              </Row>
            ))}
            {b.total ? (
              <Row className="cn-border" style={{ borderTop: `2px solid ${c.heading}` }}>
                <Column
                  className="cn-heading"
                  style={{ padding: '10px 0', fontSize: 15, fontWeight: 700, color: c.heading }}
                >
                  {b.total.label}
                </Column>
                <Column
                  className="cn-heading"
                  style={{
                    padding: '10px 0',
                    fontSize: 15,
                    fontWeight: 700,
                    color: c.heading,
                    textAlign: 'right',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {b.total.amount}
                </Column>
              </Row>
            ) : null}
          </Section>
        );
      case 'signoff':
      default:
        return null;
    }
  });
  const signoff = blocks?.find((b) => b.type === 'signoff');
  const signoffEl =
    signoff?.type === 'signoff' ? (
      <Text
        className="cn-text"
        style={{ margin: '0 0 24px', fontSize: 15, lineHeight: '22px', color: c.text }}
      >
        {signoff.name}
        {signoff.role ? (
          <>
            <br />
            <span className="cn-muted" style={{ color: c.muted, fontSize: 13 }}>
              {signoff.role}
            </span>
          </>
        ) : null}
      </Text>
    ) : null;

  const smallPrint: CSSProperties = { margin: 0, fontSize: 12, lineHeight: '18px', color: c.muted };
  const footerLinks = (color: string, cls = 'cn-muted') => (
    <>
      <Link
        className={cls}
        href={partner ? `https://${partner.domain}` : 'https://curvenote.com'}
        style={footerLinkStyle(color)}
      >
        {partner ? partner.domain : 'curvenote.com'}
      </Link>
      {footer?.preferences ? (
        <>
          {' · '}
          <Link className={cls} href={footer.preferences} style={footerLinkStyle(color)}>
            Email preferences
          </Link>
        </>
      ) : null}
      {footer?.unsubscribe ? (
        <>
          {' · '}
          <Link className={cls} href={footer.unsubscribe} style={footerLinkStyle(color)}>
            {footer.preferences ? 'Unsubscribe' : 'Email preferences'}
          </Link>
        </>
      ) : null}
    </>
  );
  // Why they got it in a paragraph of its own, then the links on a line under it.
  const footerNote = (color: string, linkColor = color, cls = 'cn-muted', marginTop = 6) => (
    <>
      {footer?.reason || footer?.address ? (
        <Text className={cls || undefined} style={{ ...smallPrint, color, marginTop }}>
          {footer?.reason ? <>{footer.reason} </> : null}
          {footer?.address ? <>{footer.address}.</> : null}
        </Text>
      ) : null}
      <Text
        className={cls || undefined}
        style={{
          ...smallPrint,
          color,
          marginTop: footer?.reason || footer?.address ? 6 : marginTop,
        }}
      >
        {footerLinks(linkColor, cls)}
      </Text>
    </>
  );

  const grayWordmark = (w: number) => (
    <Img
      src={img('wordmark-gray')}
      width={w}
      height={Math.round(w / 5.86)}
      alt="Curvenote"
      style={{ display: 'inline-block', verticalAlign: 'middle', border: 0 }}
    />
  );
  const creditLink = (content: ReactNode) => (
    <Link
      href="https://curvenote.com"
      className="cn-muted"
      style={{ color: c.muted, textDecoration: 'none', verticalAlign: 'middle' }}
    >
      {content}
    </Link>
  );
  // Curvenote at the foot of a partner's email: “Example Portal runs on [the wordmark]”, no period.
  const creditEl = partner ? (
    <Text
      className="cn-muted"
      style={{ ...smallPrint, marginTop: 14, textAlign: center ? 'center' : 'left' }}
    >
      <span style={{ verticalAlign: 'middle', marginRight: 6 }}>{`${partner.name} runs on`}</span>
      {creditLink(grayWordmark(64))}
    </Text>
  ) : null;

  // The guides: a partner's own, unless others are given; shown where the look has its rail, or
  // where `links` asks.
  const guides: Guides | undefined =
    givenGuides ??
    (partner
      ? {
          links: partner.links,
          support: { label: partner.support, href: `mailto:${partner.support}` },
        }
      : undefined);
  const showLinks = !!guides && (links ?? look.footer === 'rail');
  const railTint = drawn === 'dark' ? (partner?.tintDark ?? c.panel) : '#f3f4f5';
  const railHead = (label: string) => (
    <Text
      className="cn-heading cn-border"
      style={{
        margin: '0 0 8px',
        paddingBottom: 6,
        fontSize: 14,
        fontWeight: 600,
        color: c.heading,
        borderBottom: `1px solid ${c.heading}`,
      }}
    >
      {label}
    </Text>
  );
  const railLink = (label: string, href: string) => (
    <Text key={label} style={{ margin: '6px 0 0', fontSize: 14 }}>
      <Link className="cn-text" href={href} style={{ color: c.text, textDecoration: 'none' }}>
        {label} ⟶
      </Link>
    </Text>
  );
  const railColumns = guides ? (
    <Row>
      <Column style={{ width: '50%', verticalAlign: 'top', paddingRight: 16 }}>
        {railHead('Getting started')}
        {guides.links.map((l) => railLink(l.label, l.href))}
      </Column>
      <Column style={{ width: '50%', verticalAlign: 'top', paddingLeft: 16 }}>
        {railHead('Support')}
        {railLink(guides.support.label, guides.support.href)}
      </Column>
    </Row>
  ) : null;
  // With the links, the foot is the rail: the links and the small print together on gray. The ink
  // foot keeps its band, with the links on gray above it. Without them, the rail is a plain foot.
  const footerKind: Look['footer'] =
    showLinks && look.footer !== 'ink' ? 'rail' : look.footer === 'rail' ? 'partner' : look.footer;
  const guidesEl =
    showLinks && footerKind === 'ink' ? (
      <Section
        className="cn-panel"
        style={{ backgroundColor: railTint, padding: `28px ${pad}px`, textAlign: 'left' }}
      >
        {railColumns}
      </Section>
    ) : null;

  const footerEl = (() => {
    switch (footerKind) {
      case 'partner':
        return (
          <Section
            style={{ padding: `8px ${pad}px ${pad}px`, textAlign: center ? 'center' : 'left' }}
          >
            <Section
              className="cn-border"
              style={{ borderTop: `1px solid ${c.border}`, paddingTop: 16 }}
            >
              <Text className="cn-muted" style={smallPrint}>
                {partner ? `${partner.name} · Questions? ${partner.support}` : null}
              </Text>
              {footerNote(c.muted)}
              {creditEl}
            </Section>
          </Section>
        );
      case 'rail':
        return (
          <Section
            className="cn-panel"
            style={{ backgroundColor: railTint, padding: `28px ${pad}px`, textAlign: 'left' }}
          >
            {railColumns}
            {partner ? null : (
              <Text className="cn-muted" style={{ ...smallPrint, marginTop: 22 }}>
                Curvenote · Connected knowledge for a computable world.
              </Text>
            )}
            {footerNote(c.muted, c.muted, 'cn-muted', partner ? 22 : 6)}
            {creditEl}
          </Section>
        );
      case 'ink':
        return (
          <Section
            className="cn-band"
            style={{ backgroundColor: c.band, padding: `24px ${pad}px` }}
          >
            <Img src={img('wordmark-white')} width={104} height={18} alt="Curvenote" />
            {footerNote('#c9c1cf', '#ffffff', '', 12)}
          </Section>
        );
      case 'mark':
      case 'quiet':
        return (
          <Section
            style={{ padding: `8px ${pad}px ${pad}px`, textAlign: center ? 'center' : 'left' }}
          >
            <Section
              className="cn-border"
              style={{ borderTop: `1px solid ${c.border}`, paddingTop: 16 }}
            >
              <Text className="cn-muted" style={smallPrint}>
                {partner
                  ? `${partner.name}, with Curvenote · Questions? ${partner.support}`
                  : 'Curvenote · Connected knowledge for a computable world.'}
              </Text>
              {footerNote(c.muted)}
            </Section>
          </Section>
        );
    }
  })();

  const edges = look.ground === 'white' || look.ground === 'paper';

  return (
    <Html lang="en">
      <Head>
        <title>{subject ?? heading}</title>
        <meta name="color-scheme" content={scheme === 'auto' ? 'light dark' : scheme} />
        <meta name="supported-color-schemes" content={scheme === 'auto' ? 'light dark' : scheme} />
        {scheme === 'auto' ? <style>{darkCss(paint(look, 'dark', partner))}</style> : null}
      </Head>
      <Preview>{preview}</Preview>
      {/* The language and direction again on the body and its child: some clients strip <html>'s. */}
      <Body
        lang="en"
        dir="ltr"
        className="cn-page"
        style={{
          backgroundColor: c.page,
          margin: 0,
          padding: edges ? '8px 0' : '40px 0',
          fontFamily: bodyFont,
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        <Container
          lang="en"
          dir="ltr"
          className="cn-card"
          style={{
            maxWidth: look.width,
            width: '100%',
            backgroundColor: c.card,
            border: edges ? 'none' : `1px solid ${c.frame}`,
          }}
        >
          {look.accent === 'gradient-top' ? gradient : null}
          {look.accent === 'partner-bar' ? partnerBar : null}
          {header}
          {look.accent === 'gradient-under' ? gradient : null}
          {look.accent === 'partner-bar-under' ? partnerBar : null}
          {look.accent === 'gradient-header' ? (
            <Section style={{ padding: `16px ${pad}px 0` }}>{gradient}</Section>
          ) : null}
          <Section style={{ padding: `0 ${pad}px`, textAlign: look.align }}>
            {eyebrowEl}
            {heading ? (
              <Heading
                as="h1"
                className="cn-heading"
                style={headingStyle({
                  size: look.headingSize,
                  font: headingFont,
                  color: c.heading,
                  afterEyebrow: !!eyebrowEl,
                })}
              >
                {heading}
              </Heading>
            ) : null}
            <Section className="cn-content" style={{ fontFamily: bodyFont, textAlign: look.align }}>
              {children}
            </Section>
            {blockEls}
            {detailsEl}
            {ctaEl}
            {codeEl}
            {footnote ? (
              <Text
                className="cn-muted"
                style={{ margin: '0 0 24px', fontSize: 13, lineHeight: '20px', color: c.muted }}
              >
                {footnote}
              </Text>
            ) : null}
            {signoffEl}
          </Section>
          {look.accent === 'gradient-footer' ? (
            <Section style={{ padding: `0 ${pad}px 8px` }}>{gradient}</Section>
          ) : null}
          {guidesEl}
          {footerEl}
        </Container>
      </Body>
    </Html>
  );
}

const HEADING_MARGIN = '28px 0 16px';
const HEADING_MARGIN_AFTER_EYEBROW = '10px 0 16px';
const HEADING_LINE_HEIGHT = 1.2;
const HEADING_WEIGHT = 700;
const HEADING_LETTER_SPACING = '-0.015em';

function headingStyle({
  size,
  font,
  color,
  afterEyebrow,
}: {
  size: number;
  font: string;
  color: string;
  afterEyebrow: boolean;
}): CSSProperties {
  return {
    margin: afterEyebrow ? HEADING_MARGIN_AFTER_EYEBROW : HEADING_MARGIN,
    fontFamily: font,
    fontSize: size,
    lineHeight: `${Math.round(size * HEADING_LINE_HEIGHT)}px`,
    fontWeight: HEADING_WEIGHT,
    letterSpacing: HEADING_LETTER_SPACING,
    color,
  };
}

function footerLinkStyle(color: string): CSSProperties {
  return { color, textDecoration: 'underline' };
}
