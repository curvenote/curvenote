module.exports = {
  root: true,
  extends: ['../eslintrc.library.cjs', '../../eslintrc.tailwind.cjs'],
  plugins: ['react-hooks'],
  rules: {
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
  },
};
