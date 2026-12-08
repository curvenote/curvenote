---
title: Corresponding Author
---

+++ { "id": "authors-corresponding:overview" }

Mark one author as `corresponding` and give them an `email`. If no author is marked, MyST marks the first author who has an email and doesn't set `corresponding`, so it skips authors with `corresponding: false`.
Feel free to also include other details of the corresponding author(s), including their affiliation, and other contact information (phone, fax, etc) if available.

+++

## MyST Example

+++ { "id": "authors-corresponding:example:myst" }

Mark the author you wish to be corresponding with `corresponding: true`, and add their `email`.

```{code-block} yaml
:linenos:
:emphasize-lines: 4,5
---
authors:
  - name: Your Author Name
    email: author@university.edu
    corresponding: true
---
```

See [MyST documentation](https://mystmd.org/guide/frontmatter#authors).

+++

## Quarto Example

+++ { "id": "authors-corresponding:example:quarto" }

Mark the author you wish to be corresponding with `corresponding: true`, and add their `email`.

```{code-block} yaml
:linenos:
:emphasize-lines: 4,5
---
author:
  - name: Your Author Name
    email: author@university.edu
    corresponding: true
---
```

See [Quarto documentation](https://quarto.org/docs/authoring/front-matter.html#author).
