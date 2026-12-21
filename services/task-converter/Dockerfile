# Node.js 22.x (bookworm — bullseye security packages 404 on current Debian mirrors)
FROM node:22.23.5-bookworm-slim

# System deps: pinned upstream Pandoc, unoconv, LibreOffice (writer) for unoconv, typst.
# Debian bookworm's Pandoc is much older than upstream, so install the release package, at a
# pinned version with its checksum verified.
ARG PANDOC_VERSION=3.11
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        unoconv \
        libreoffice-writer \
        xz-utils; \
    case "${arch}" in \
        amd64) pandoc_sha=89d4c9d97818c62a97157f0072844e4602c6cee795bf84abd1aee7273abcda99 ;; \
        arm64) pandoc_sha=d03e1be90fa510aaddc9b1e17f3e4615de0ab8a0aa7e7553502a3c9701887730 ;; \
        *) echo "No Pandoc ${PANDOC_VERSION} package for ${arch}" >&2; exit 1 ;; \
    esac; \
    deb="pandoc-${PANDOC_VERSION}-1-${arch}.deb"; \
    curl -fsSL "https://github.com/jgm/pandoc/releases/download/${PANDOC_VERSION}/${deb}" -o "/tmp/${deb}"; \
    echo "${pandoc_sha}  /tmp/${deb}" | sha256sum -c -; \
    apt-get install -y --no-install-recommends "/tmp/${deb}"; \
    rm -rf "/tmp/${deb}" /var/lib/apt/lists/*; \
    pandoc --version | head -n 1

# Install typst from GitHub release (match image arch)
ARG TARGETARCH
ARG TYPST_VERSION=0.14.2
RUN ARCH="$(case "${TARGETARCH}" in amd64) echo x86_64;; arm64) echo aarch64;; *) echo x86_64;; esac)" \
    && curl -sSL "https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-${ARCH}-unknown-linux-musl.tar.xz" \
    | tar -xJ -C /tmp \
    && mv "/tmp/typst-${ARCH}-unknown-linux-musl/typst" /usr/local/bin/ \
    && rm -rf /tmp/typst-*

# Curvenote CLI (latest)
RUN npm update -g npm \
    && npm i -g curvenote@latest

WORKDIR /usr/app

# Pre-built assets (copied into this folder by build:service or local.sh before docker build)
COPY dist/ ./dist/
COPY package.json package-lock.json ./
COPY typst-plain/ ./typst-plain/
COPY NOTICE ./NOTICE

RUN npm ci

CMD ["npm", "run", "start"]
