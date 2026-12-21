// Tailwind lint: className, cn() and cva(). Class lists kept outside JSX go through cn().
// Checks against the SCMS's CSS by default; code another app builds sets its own
// settings['better-tailwindcss'].entryPoint.
const path = require('path');

// Classes styled by plain CSS or used as hooks, not Tailwind utilities.
const MARKER_CLASSES = [
  '^dark$',
  '^(all-)?small-caps$',
  '^hide-scrollbar$',
  '^not-prose$',
  '^ph-no-capture$',
  '^docx-preview-',
  '^report-plot',
  '^mermaid-container$',
  '^site-preview$',
  '^group-(container|items)$',
];

// A ternary or `&&` that picks a class string.
const PICKS_CLASSES =
  ':matches(ConditionalExpression, LogicalExpression[operator="&&"]):has(> Literal[value=/\\S/])';

module.exports = {
  plugins: ['better-tailwindcss'],
  settings: {
    'better-tailwindcss': {
      entryPoint: path.join(__dirname, 'platform/scms/app/styles/root.css'),
    },
  },
  rules: {
    'better-tailwindcss/no-unknown-classes': ['error', { ignore: MARKER_CLASSES }],
    'better-tailwindcss/no-conflicting-classes': 'error',
    'better-tailwindcss/no-duplicate-classes': 'error',
    'no-restricted-syntax': [
      'error',
      {
        selector: `JSXAttribute[name.name=/^(class|className)$/] > JSXExpressionContainer > ${PICKS_CLASSES}`,
        message:
          "Pick Tailwind classes with cn() (`cn(base, cond && '…', { '…': cond })`), not a bare ternary or `&&`.",
      },
    ],
  },
};
