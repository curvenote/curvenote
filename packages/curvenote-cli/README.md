# `curvenote`

[![curvenote on npm](https://img.shields.io/npm/v/curvenote.svg)](https://www.npmjs.com/package/curvenote)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/curvenote/curvenote/blob/main/LICENSE)
![CI](https://github.com/curvenote/curvenote/workflows/CI/badge.svg)

Create, edit, share and publish scientific documents.

## Overview

`curvenote` is an open source library and command line interface (CLI) to create share and publish technical documents.

- Write papers and reports in Markdown and Jupyter ([docs](https://curvenote.com/docs/cli))
- Create and share interactive websites ([docs](https://curvenote.com/docs/web))
- Export to Word, LaTeX, and PDF with any [template](https://github.com/curvenote/templates) ([docs](https://curvenote.com/docs/export))

In addition to being completely local, `curvenote` can optionally sync content to <https://curvenote.com> to allow you to work with collaborators who enjoy WYSIWYG editing, commenting & real time collaboration for technical documents.

## Get Started

Curvenote is available through Node and NPM. Unless you already have this on your system you will have to [install NodeJS](https://curvenote.com/docs/cli/installing-prerequisites). See [full install instructions](https://curvenote.com/docs/cli/installing) in the docs!

```bash
npm install -g curvenote
curvenote init
curvenote start
curvenote deploy
```

[![](images/cli-init.png)](https://curvenote.com/docs/web)

## Built with Curvenote

Curvenote allows you to easily create, edit, and publish content to the web as a fast, optimized site with interactive citations, cross-referencing, math, and dynamic figures from Jupyter Notebooks.

Curvenote can be used to create all sorts of open-access content, click the links below to see some examples!

- [Courses](https://geosci-inversion.curve.space) & [books](https://climasoma.curve.space/)
- [Seminar](https://seminars.simpeg.xyz/) & [conference](https://transform.softwareunderground.org/) websites
- [Blogs](https://curvenote.com/blog) & [technical websites](https://www.stevejpurves.com/blog)
- [Papers](https://www.stevejpurves.com/la-palma-earthquakes) & [reports](https://www.stevejpurves.com/computational-finance)
- [Documentation](http://curvenote.com/docs)
- [Sharing Jupyter Notebooks](https://jarmitage.curve.space/)

### Interactive and Linked

The default website you create can have interactive Jupyter Notebook features, and live-preview of cross-references and citations.

[PhD Thesis](https://phd.row1.ca/) with linked references, equations, and export to PDF.
[![](images/phd-simple.gif)](https://phd.row1.ca/)

[Interactive Papers](https://www.stevejpurves.com/la-palma-earthquakes/interactive-timelines-altair) with Jupyter Notebooks and interactive visualizations.
[![](images/web-interactive.gif)](https://www.stevejpurves.com/la-palma-earthquakes/interactive-timelines-altair)

These interactive scientific sites can be easily deployed on a hosting service called [curve.space](https://curve.space) or can also be hosted on your own custom domain.

## Site templates

`site.template` in `curvenote.yml` sets the theme used by `curvenote start`, `build` and `deploy`. `curvenote init` writes the default, the latest Curvenote theme:

```yaml
site:
  template: curvenote@latest
```

| Value                                                                                                                  | What the CLI uses                                    |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Omitted                                                                                                                | The default, `curvenote@latest`                      |
| `curvenote`                                                                                                            | The default, `curvenote@latest`                      |
| `curvenote@latest`                                                                                                     | The `latest` branch of the Curvenote theme           |
| `curvenote@v2.3.1` (or any tag, branch or commit)                                                                      | That tag, branch or commit of the Curvenote theme    |
| `./my-theme`                                                                                                           | A local folder that contains a `template.yml`        |
| `https://github.com/org/repo/archive/refs/tags/v1.2.0.zip`                                                             | That zip, as written                                 |
| `https://github.com/org/repo`, `https://github.com/org/repo.git`, `git@github.com:org/repo.git`, `github.com/org/repo` | The `main` branch of the repo, as a zip              |
| `https://github.com/org/repo@v1.2.0` (or `@latest`, `@main`, `@<commit>`)                                              | That tag, branch or commit of the repo, as a zip     |
| `https://github.com/org/repo/releases/tag/v1.2.0`                                                                      | The `v1.2.0` tag, as a zip                           |

`curvenote` is the only theme name. Anything else falls back to the default template and prints a warning with the value it ignored. That includes other names (such as `book-theme` or `Curvenote`), other hosts, `http://` URLs, files that are not zips, GitHub `/tree/` and `/blob/` links, and a bare `owner/repo`. The `--template` option of `start` follows the same rules.

Downloaded templates are cached in `_build/templates/site/`, one folder per URL, and are not refreshed. Use a tag or commit to pin a version, or run `curvenote clean --templates` to download again. If a branch and a tag share a name, GitHub picks one; use the `/releases/tag/` link or a `.../archive/refs/tags/<tag>.zip` URL to ask for the tag. If a folder with a `template.yml` is named `curvenote`, it is used instead of the name; write `./curvenote` to be explicit. A template is code that runs on your machine, so only use templates you trust.

Commands that rewrite `curvenote.yml` keep `site.template` as you wrote it.

When the theme is running, the link that `curvenote start` prints ends in `?params=`, a base64url encoded JSON object with the CLI version, for example `{"version":"0.17.5"}`, for the theme to read.

## Work locally with Live Reload

The client library is entirely local, and rebuilds in ~50ms for most projects. Meaning you can preview your content as you are writing!

[![](images/live-reload.gif)](https://www.stevejpurves.com/la-palma-earthquakes/interactive-timelines-altair)

## Direct export from Curvenote

First login, see [authentication docs](https://curvenote.com/docs/cli/authentication) to get an API token.

```bash
curvenote token set
> YOUR_API_TOKEN
```

Then you can directly export your curvenote documents to:

- Microsoft Word (.docx)
- Markdown (.md) - using MyST
- LaTeX (.tex)
- PDF (.pdf)

```bash
curvenote export docx https://curvenote.com/@curvenote/blog/communicating-science communicating-science.docx
curvenote export md https://curvenote.com/@curvenote/blog/version-control-for-scientists version-control.md
curvenote export tex https://curvenote.com/@curvenote/blog/version-control-for-scientists version-control.tex -template plain_latex
curvenote export pdf https://curvenote.com/@curvenote/blog/version-control-for-scientists version-control.pdf -template arxiv_nips
```

## LaTeX and PDF Dependencies

Exporting to:

- LaTeX (`latex`|`tex`) with a template option specified
- or to PDF

Requires the [jtex](https://pypi.org/project/jtex/) python package to be installed and available on the user's `PATH`.

With python 3.7 or greater installed, install `jtex` via pip:

```bash
python -m pip install jtex
```
