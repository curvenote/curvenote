module.exports = {
  root: true,
  extends: ['curvenote', '../../eslintrc.tailwind.cjs'],
  plugins: ['react-hooks'],
  ignorePatterns: ['**/*.d.ts'],
  rules: {
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
  },
};
