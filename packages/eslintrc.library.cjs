// Shared ESLint config for the publishable @curvenote/* packages.
//
// These packages are built with `tsc`, which keeps import specifiers verbatim.
// `import/extensions` requires explicit ESM file extensions on relative imports
// (`./x.js`, `./x/index.js`) so the emitted `dist` resolves under Node's native
// ESM loader. Without it, extensionless or bare directory imports (`from '.'`,
// `from './components'`) compile fine but throw ERR_UNSUPPORTED_DIR_IMPORT when
// the package is consumed outside a bundler (e.g. left external in an SSR build).
module.exports = {
  extends: ['curvenote'],
  rules: {
    'import/extensions': ['error', 'ignorePackages'],
  },
};
