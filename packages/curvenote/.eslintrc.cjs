module.exports = {
  root: true,
  extends: ['curvenote'],
  ignorePatterns: ['**/*.d.ts'],
  rules: {
    // The CLI ships as one esbuild bundle: what it imports is bundled in, so devDependencies.
    'import/no-extraneous-dependencies': [
      'error',
      { devDependencies: true, optionalDependencies: false, peerDependencies: true },
    ],
  },
};
