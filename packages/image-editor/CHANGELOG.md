# @curvenote/image-editor

## 0.3.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - My Account can use the picture of a linked Google, GitHub or Bluesky account as the profile photo. The image editor offers photos from other sources and can be opened from outside. A source's `load` receives an abort signal, `words.sources` words the heading above them, and `PHOTO` (the default photo words) is exported.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Lints the editor's Tailwind classes; two class ternaries now go through `cn()`.

## 0.2.1

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The editor can reframe an image from the one first chosen, not only from the saved crop. An upload is given the image's `framing`, and `original()`, which makes the chosen image at most 2048 px on its long side, when a new one was chosen. Passed back as the editor's `original`, the dialog opens on that image, framed as it was saved. Editors that don't pass `original` work as before.

## 0.2.0

### Minor Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - `@curvenote/image-editor` is now in `packages/` (private until its first npm publish): it no longer needs `@curvenote/ui` (its tooltip and `cn` are its own), takes React 18 or 19, and asks for an image from another origin with CORS so it can be reframed. The submission SEO page uses it for the thumbnail (16:9) and banner (3:1): click or drop an image, frame it, and it uploads to the site's public folder. "Reset to submitted" shows the submitted image in its place while it's hovered, and the "Set here" badges are gone.

## 0.1.0

### Minor Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - A new package: choose, frame and save an image in the browser — an avatar, a banner, a thumbnail. Drag, zoom (slider, wheel, keys) and a background in a dialog; saved as WebP (PNG where WebP can't be written) and uploaded through `upload` or an `ImageEditorProvider` (`uploadTo` posts to an endpoint), or kept as a data URL.

### Patch Changes

- Updated dependencies:
  - @curvenote/ui@0.1.0
