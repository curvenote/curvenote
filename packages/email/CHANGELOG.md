# @curvenote/email

## 0.2.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A partner's emails show that partner's own support address.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The SCMS admin test email and the generic notification email are drawn in the new brand frame (`BrandEmail`), through `ScmsBrandEmail`, which every SCMS email will share. A deployment whose `app.branding.brand` names a partner gets that partner's look; every other deployment gets Curvenote's. The DOI emails are drawn through `ScmsBrandEmail` too, so they follow it and gain the email preferences link in their footer; `ScmsBrandEmail` takes a `tree` for a message with links, bold text or a quote. The partners' definitions move to `@curvenote/email` (`partners`). `BrandEmail` leaves out its heading when it is empty, for a message that brings its own, and its footer can link to email preferences and to unsubscribe separately.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The site access, work access, sign-up approval request and help request emails are drawn in the brand frame through `ScmsBrandEmail`. Access emails say who added the person, to what and with which role (capitalized), with a fallback when the inviter is unknown; the site email uses the site's title. The approval request links to the user in the admin users list, and the help request quotes the message with a button to email the user; neither shows the email preferences link. Subjects come from new helpers in `@curvenote/scms-core` (`siteRoleEmailSubject`, `workRoleEmailSubject`, `approvalRequestEmailSubject`, `helpRequestEmailSubject`); the compute upsell keeps its own subject. The admin Email Test page can preview the help request. `EmailContent` takes `placeholders={false}` so `ScmsBrandEmail` draws text such as a user's help message as written, braces included.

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
