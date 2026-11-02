import { defineConfig } from 'tsup';

export default defineConfig({
  // server and emails are UI-free / server-only entry points (see src/server.ts). Splitting
  // shares the modules they have in common with index, so a consumer of several entries loads
  // each module once.
  entry: ['src/index.ts', 'src/server.ts', 'src/emails.ts'],
  format: ['esm'],
  dts: true,
  splitting: true,
  sourcemap: true,
  clean: true,
  loader: {
    '.svg': 'dataurl', // Inlines SVGs as data URLs
  },
  external: [
    // Keep React and other peer deps external
    'react',
    'react-dom',
    'react-router',
    '@react-router/node',
    '@react-router/dev',
    '@react-router/express',
  ],
  // Ensure we preserve the .js extensions in imports
  outExtension: ({ format }) => ({
    js: '.js',
  }),
});
