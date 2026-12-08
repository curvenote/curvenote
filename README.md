# Curvenote Open Core Platform

[![License](https://img.shields.io/badge/license-MIT%20%2B%20Enterprise-blue.svg)](LICENSE)
[![CI](https://github.com/curvenote/curvenote/workflows/CI/badge.svg)](https://github.com/curvenote/curvenote/actions)

The Curvenote Open Core Platform is the open source core of [Curvenote](https://curvenote.com): a web app for submitting, checking, reviewing and publishing scientific work.

## Get started

You need Git, [Bun](https://bun.sh), Node.js 22 or later, and Docker with Compose. [`DEVELOPMENT.md`](DEVELOPMENT.md) takes you from a fresh clone to a running platform, with its database, file storage and local sign-in.

## What's inside

**Apps**

- [`platform/scms`](platform/scms): the platform's web app, built with React Router
- [`platform/relay`](platform/relay): the check relay, which connects the platform to outside checking services
- [`services/task-converter`](services/task-converter): a service that converts documents in the background

**Main packages**

- [`packages/scms-core`](packages/scms-core) and [`packages/scms-server`](packages/scms-server): the platform's shared interface and server code
- [`packages/scms-db`](packages/scms-db) and [`prisma`](prisma): the database client, schema and migrations
- [`packages/check-definitions`](packages/check-definitions), [`packages/check-implementations`](packages/check-implementations) and [`packages/check-ui`](packages/check-ui): checks on submitted work, and how their results are shown
- [`packages/common`](packages/common), [`packages/blocks`](packages/blocks) and [`packages/cdn`](packages/cdn): shared types, and loading published content

**Enterprise**

- [`ee/sites`](ee/sites): journals and sites on the platform, under a separate license (see [License](#license))

## The Curvenote CLI

The `curvenote` command line tool is on [npm](https://www.npmjs.com/package/curvenote):

```bash
npm install -g curvenote
```

See the [Curvenote docs](https://curvenote.com/docs) for how to write, preview and publish with it. Its source was in this repository up to CLI version 0.19.2.

## Releases

Since October 2026, each commit on `main` is one release. Development happens in a private repository, and each release is copied here once it has been checked.

## License

Most of this repository is under the MIT license. Code in [`ee/`](ee) is under the [Curvenote Enterprise license](ee/LICENSE), and [`docs/`](docs) is under CC BY 4.0. [`LICENSE`](LICENSE) has the details, and [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) covers code from other projects.
