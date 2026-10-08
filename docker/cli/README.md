# Curvenote CLI container images

General-purpose images for running the [Curvenote CLI](https://www.npmjs.com/package/curvenote).

Image: `ghcr.io/curvenote/cli`

## Usage

```bash
docker run --rm -v "$PWD":/work -w /work ghcr.io/curvenote/cli:latest --help
docker run --rm -v "$PWD":/work -w /work ghcr.io/curvenote/cli:latest submit my-venue
```

Use the slim image when you do not need PDF/image tooling:

```bash
docker run --rm -v "$PWD":/work -w /work ghcr.io/curvenote/cli:latest-slim --help
```

## Variants

| Target | Tag suffix | Contents |
|--------|------------|----------|
| `full` (default tags) | none (e.g. `latest`, `0.16.5`) | Curvenote CLI, Typst, Noto fonts, Inkscape, ImageMagick, WebP, Ghostscript |
| `slim` | `-slim` (e.g. `latest-slim`) | Curvenote CLI only |

Typst is whatever version was latest when the image was built. The Curvenote CLI version matches the image tag (and the npm release).

## Tags

Published when the `curvenote` npm package is released:

| Tag | Meaning |
|-----|---------|
| `0.16.5` / `0.16.5-slim` | Exact CLI version |
| `0.16` / `0.16-slim` | Latest patch for that minor |
| `0` / `0-slim` | Latest minor/patch for that major |
| `latest` / `latest-slim` | Latest CLI release |
