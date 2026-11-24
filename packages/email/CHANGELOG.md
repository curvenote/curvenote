# @curvenote/email

## 0.2.0

### Minor Changes

- Updates to the emails of an app outside this repository.

## 0.1.0

### Minor Changes

- Thanks [@jillianlhale](https://github.com/jillianlhale)! - `BrandEmail` draws white-label customers' emails (`partner`, with eight `PARTNER_LOOKS` that lead with their brand, and a `credit` for Curvenote at the foot, from “Built with” to none), moving gradients and shapes as GIFs, and blocks for a quoted comment, a digest's items, a receipt's lines and a sign-off.

- Thanks [@jillianlhale](https://github.com/jillianlhale)! - `BrandEmail` draws a Curvenote email in the brand, in one of twenty looks (`LOOKS`), light, dark or following the mail client.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A new package, `@curvenote/email`, makes emails from MyST.

  - `EmailContent` renders our mdast as React Email components: paragraphs, headings, bold, italic and the other marks, links, lists, quotes, dividers, images, and figures with their captions.
  - `toEmailTree` flattens whatever an email can't hold (a table, a callout, code, math) to its text, so any document makes a working email.
  - `values` fills `{{ name }}` placeholders, as the WYSIWYG editor writes them. A missing value falls back to the placeholder's `default("…")`. A `placeholder` function can instead write one for a mail service to fill, such as Resend's `{{{FIRST_NAME|there}}}`. `fillPlaceholders` does the same for any string.
  - `resolveSrc` turns an image's stored address into one an email client can load, and `fill` changes every run of text after that.
  - `Email` is a plain layout to put it in; `defaultStyles` can be overridden, for example to draw the same content on a web page.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Jinja-style placeholders are now remyst syntax, off by default. Turn on `syntax.placeholders` and `{{ name }}` and `{{ name | default("there") }}` are read as `placeholder` nodes (`name`, `fallback`) for a host to fill in.

  - A `placeholder` node is always written back as one. With the option on, a literal `{{` in text is escaped so it doesn't read back as one.
  - `@curvenote/myst-project`'s `fromMyst`, `toMyst` and `docFromMyst` take `{ placeholders: true }`.
  - The WYSIWYG editor reads and writes the `placeholder` node. Text in the same form still becomes a placeholder when it's loaded, typed or pasted, so a reader without the option keeps working.
  - `@curvenote/email` fills the node as it fills the text form.

### Patch Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - A quote no longer ends with a gap: its last paragraph or list drops its bottom margin, so the space after a quote is the quote's own.
