# MinIO server + mc client for the local dev stack and CI. Docker Compose builds it from source.
#
# MinIO no longer publishes community images or binaries: minio/minio and minio/mc are
# gone from Docker Hub and quay.io, and dl.min.io returns 410. The GitHub repos are
# archived but public (AGPL-3.0), so this builds the same pinned releases the stack used.
# One image serves both the `minio` service (its healthcheck runs `mc ready`) and
# `minio-init` (bucket setup with mc).
ARG MINIO_TAG=RELEASE.2025-04-22T22-12-26Z
ARG MC_TAG=RELEASE.2025-04-16T18-13-26Z

# Compile on the build machine's platform and cross-compile for the target, so a
# multi-arch build (amd64 + arm64) needs no emulation.
FROM --platform=$BUILDPLATFORM golang:1.24-alpine AS build
RUN apk add --no-cache git
ARG MINIO_TAG
ARG MC_TAG
ARG TARGETOS
ARG TARGETARCH
ENV CGO_ENABLED=0
WORKDIR /src
# Same flags as upstream's release build; gen-ldflags stamps the version from the tag
# (RELEASE.2025-04-22T22-12-26Z -> 2025-04-22T22:12:26Z) so `minio --version` reports it.
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
  set -eu; \
  stamp() { echo "$1" | sed -E 's/^RELEASE\.([0-9]+-[0-9]+-[0-9]+)T([0-9]+)-([0-9]+)-([0-9]+)Z$/\1T\2:\3:\4Z/'; }; \
  git clone --quiet --depth 1 --branch "$MINIO_TAG" https://github.com/minio/minio.git minio; \
  (cd minio && GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -tags kqueue -trimpath \
    -ldflags "$(MINIO_RELEASE=RELEASE go run buildscripts/gen-ldflags.go "$(stamp "$MINIO_TAG")")" -o /out/minio); \
  git clone --quiet --depth 1 --branch "$MC_TAG" https://github.com/minio/mc.git mc; \
  (cd mc && GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -tags kqueue -trimpath \
    -ldflags "$(MC_RELEASE=RELEASE go run buildscripts/gen-ldflags.go "$(stamp "$MC_TAG")")" -o /out/mc)

FROM alpine:3.20
RUN apk add --no-cache ca-certificates
COPY --from=build /out/minio /out/mc /usr/bin/
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
