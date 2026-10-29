# @curvenote/render-base

The MyST component and theme providers the SCMS renders MyST content with. It re-exports them from
[`myst-to-react`](https://www.npmjs.com/package/myst-to-react) and
[`@myst-theme/providers`](https://www.npmjs.com/package/@myst-theme/providers), so any renderer
written for those packages works here too:

```tsx
import { MyST, ThemeProvider, Theme } from '@curvenote/render-base';
import { DEFAULT_RENDERERS } from 'myst-to-react';

<ThemeProvider theme={Theme.light} setTheme={() => {}} renderers={DEFAULT_RENDERERS}>
  <MyST ast={ast} />
</ThemeProvider>;
```
