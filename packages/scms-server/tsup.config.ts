import { defineConfig } from 'tsup';

export default defineConfig({
  // `testing/index` is the shared test fixtures (`@curvenote/scms-server/testing`): test code only.
  entry: { index: 'src/index.ts', 'testing/index': 'src/testing/index.ts' },
  format: ['esm'],
  dts: true,
  // Splitting keeps modules that are imported dynamically (the storage providers) in their own
  // chunks, so their SDKs load when first used rather than with the main bundle.
  splitting: true,
  sourcemap: true,
  clean: true,
  external: [
    // Keep dependencies that should remain external
    'react',
    'react-dom',
    'react-router',
    '@react-router/node',
    '@react-router/dev',
    '@react-router/express',
    '@curvenote/scms-core', // Don't bundle our own package
  ],
  // Bundled so only the functions we use are included: the date-fns entry re-exports every
  // function as its own file, about 1,000 files for Node to load on a cold start.
  noExternal: ['date-fns'],
  // Ensure we preserve the .js extensions in imports
  outExtension: ({ format }) => ({
    js: '.js',
  }),
});
