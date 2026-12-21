import type { ThemeRegistration } from 'shiki/core';

/**
 * Curvenote's Shiki theme: code takes the `--syntax-*` tokens in theme.css. The tokens change with light and dark, so one theme
 * serves both.
 */
const v = (name: string) => `var(--syntax-${name})`;

export const syntaxTheme: ThemeRegistration = {
  name: 'curvenote',
  type: 'light',
  colors: {
    'editor.foreground': v('plain'),
    'editor.background': 'transparent',
    'terminal.ansiBlack': v('plain'),
    'terminal.ansiRed': v('ansi-red'),
    'terminal.ansiGreen': v('ansi-green'),
    'terminal.ansiYellow': v('ansi-yellow'),
    'terminal.ansiBlue': v('ansi-blue'),
    'terminal.ansiMagenta': v('function'),
    'terminal.ansiCyan': v('ansi-cyan'),
    'terminal.ansiWhite': v('comment'),
    'terminal.ansiBrightBlack': v('comment'),
    'terminal.ansiBrightRed': v('ansi-red'),
    'terminal.ansiBrightGreen': v('ansi-green'),
    'terminal.ansiBrightYellow': v('ansi-yellow'),
    'terminal.ansiBrightBlue': v('ansi-blue'),
    'terminal.ansiBrightMagenta': v('function'),
    'terminal.ansiBrightCyan': v('ansi-cyan'),
    'terminal.ansiBrightWhite': v('plain'),
  },
  tokenColors: [
    { settings: { foreground: v('plain') } },
    {
      // Comments.
      scope: ['comment', 'punctuation.definition.comment', 'string.quoted.docstring.multi'],
      settings: { foreground: v('comment') },
    },
    {
      // Keywords: import, const, return, if.
      scope: [
        'keyword',
        'storage.type',
        'storage.modifier',
        'keyword.operator.new',
        'keyword.operator.expression',
        'markup.deleted',
        'punctuation.definition.deleted',
      ],
      settings: { foreground: v('keyword') },
    },
    {
      // Operators stay plain: `=`, `=>`, `.` read as punctuation, not keywords.
      scope: ['keyword.operator', 'keyword.operator.accessor', 'punctuation'],
      settings: { foreground: v('plain') },
    },
    {
      // Strings.
      scope: [
        'string',
        'string.template',
        'punctuation.definition.string',
        'markup.inline.raw',
        'markup.inserted',
        'punctuation.definition.inserted',
      ],
      settings: { foreground: v('string') },
    },
    {
      // Constants and numbers, and keys (JSON, YAML, CSS properties).
      scope: [
        'constant',
        'variable.language',
        'support.constant',
        'support.type.property-name',
        'meta.property-name',
        'entity.name.tag.yaml',
      ],
      settings: { foreground: v('constant') },
    },
    {
      // Function and type names.
      scope: [
        'entity.name.function',
        'support.function',
        'meta.function-call entity.name.function',
        'entity.name.type',
        'entity.other.inherited-class',
        'support.class',
        'support.type',
      ],
      settings: { foreground: v('function') },
    },
    {
      // Tags and attributes (JSX, HTML).
      scope: [
        'entity.name.tag',
        'support.class.component',
        'entity.other.attribute-name',
        'punctuation.definition.tag',
      ],
      settings: { foreground: v('tag') },
    },
    {
      // Parameters.
      scope: ['variable.parameter'],
      settings: { foreground: v('variable') },
    },
    {
      scope: ['markup.heading', 'markup.bold'],
      settings: { foreground: v('keyword'), fontStyle: 'bold' },
    },
    { scope: ['markup.italic'], settings: { fontStyle: 'italic' } },
  ],
};
