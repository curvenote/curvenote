const path = require('path');
const tailwind = require('../../eslintrc.tailwind.cjs');

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const UTILITY =
  'bg|text|border(?:-[trblxyse])?|ring-offset|ring|fill|stroke|from|via|to|outline|shadow|decoration|divide|accent|caret|placeholder';
const FIXED_COLOR = [
  `\\b(${UTILITY})-(${PALETTE})-\\d{2,3}\\b`,
  '-\\[#[0-9a-fA-F]',
  '-\\[(rgb|hsl|oklch|oklab)a?\\([0-9.]',
].join('|');
const FIXED_COLOR_MESSAGE =
  "A fixed color doesn't follow the theme or dark mode. Use a token (bg-primary, text-muted-foreground, border-teal-line…).";

module.exports = {
  root: true,
  extends: [
    '../eslintrc.library.cjs',
    'plugin:jsx-a11y/recommended',
    '../../eslintrc.tailwind.cjs',
  ],
  plugins: ['react-hooks', 'jsx-a11y'],
  settings: {
    'better-tailwindcss': { entryPoint: path.join(__dirname, 'lint.css') },
  },
  rules: {
    // The components' marker classes (`cn-button`), styled by registry/styles and themes.
    'better-tailwindcss/no-unknown-classes': ['error', { ignore: ['^cn-', '^dark$', '^toaster$'] }],
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
    // A scrollable code block must take keyboard focus to scroll.
    'jsx-a11y/no-noninteractive-tabindex': ['error', { tags: ['pre'] }],
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['@fontsource/*', '@fontsource-variable/*'],
            message: 'Fonts are chosen by a theme, not by the library.',
          },
        ],
      },
    ],
    'no-restricted-syntax': [
      'error',
      // The shared Tailwind config's rule, which this list replaces.
      ...tailwind.rules['no-restricted-syntax'].slice(1),
      { selector: `Literal[value=/${FIXED_COLOR}/]`, message: FIXED_COLOR_MESSAGE },
      { selector: `TemplateElement[value.raw=/${FIXED_COLOR}/]`, message: FIXED_COLOR_MESSAGE },
      {
        selector:
          "JSXAttribute[name.name='style'] Property[key.name=/^(color|background|backgroundColor|borderColor|fill|stroke|outlineColor)$/][value.value=/^(#|(rgb|hsl|oklch|oklab)a?\\([0-9.])/]",
        message: FIXED_COLOR_MESSAGE,
      },
    ],
  },
  overrides: [
    {
      // shadcn's components, hooks and highlighter, pulled as they are (`bun run pull`), reuse names from the
      // enclosing scope.
      files: [
        'registry/ui/*.tsx',
        'src/generated/ui/*.tsx',
        'src/hooks/*.ts',
        'src/lib/highlighter.tsx',
      ],
      rules: { '@typescript-eslint/no-shadow': 'off' },
    },
    {
      // A click anywhere on an input's addon focuses the input: a shortcut for the mouse, as the
      // keyboard reaches the input itself.
      files: ['registry/ui/input-group.tsx', 'src/generated/ui/input-group.tsx'],
      rules: {
        'jsx-a11y/click-events-have-key-events': 'off',
        'jsx-a11y/no-noninteractive-element-interactions': 'off',
      },
    },
    {
      files: ['scripts/*.mjs'],
      env: { node: true },
      rules: {
        'import/no-extraneous-dependencies': ['error', { devDependencies: true }],
        'no-restricted-syntax': 'off',
      },
    },
  ],
};
