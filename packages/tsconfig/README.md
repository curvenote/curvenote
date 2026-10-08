# `@curvenote/tsconfig`

Shared `tsconfig` presets. Extend them by package specifier, e.g. `"extends": "@curvenote/tsconfig/node.json"`.

| Preset | Use for |
|--------|---------|
| `base.json` | Shared strictness options (extended by the others) |
| `node.json` | Node libraries published with `.js` import specifiers (`module: node18`, `moduleResolution: node16`) |
| `node-react.json` | Node-resolved React libraries (`node.json` + DOM + JSX) |
| `bundler.json` | Libraries consumed through a bundler (`moduleResolution: bundler`) |
| `react-library.json` | Bundled React libraries (`bundler.json` + DOM + JSX) |

`vitest.config.ts` is a shared Vitest base for theme packages: `import baseConfig from '../tsconfig/vitest.config'`.
