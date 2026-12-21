const tailwind = require('../../eslintrc.tailwind.cjs');

const [, { ignore }] = tailwind.rules['better-tailwindcss/no-unknown-classes'];

module.exports = {
  root: true,
  extends: ['../eslintrc.library.cjs', '../../eslintrc.tailwind.cjs'],
  rules: {
    // The MyST renderer's classes, styled by the app that shows them.
    'better-tailwindcss/no-unknown-classes': [
      'error',
      { ignore: [...ignore, '^article$', '^exclude-from-outline$', '^hover-card-content$'] },
    ],
  },
};
