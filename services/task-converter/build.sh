#!/bin/bash

# build.sh - Build task-converter Docker image remotely (GCP Cloud Build)
# Runs build:service first so dist/ and typst-plain/ (from git) are in place.

set -e

# Settings come from .env when it exists, else from the environment.
if [ -f ".env" ]; then
    source .env
fi

if [ -z "$GCP_PROJECT" ]; then
    echo "Error: GCP_PROJECT is not set."
    echo "Copy .env.sample to .env and set GCP_PROJECT (and optionally GCP_REGION), or export them."
    exit 1
fi

echo "Building task-converter image on GCP..."
echo "Project: $GCP_PROJECT"
echo "Region: ${GCP_REGION:-us-central1}"

echo "Running build:service (packages/task-converter build → dist/; typst-plain from github.com/curvenote-themes/typst-plain)..."
bun run build:service

# Source and logs both go to the project's own Cloud Build bucket, named explicitly, so a caller
# needs access to that one bucket only. With the default source bucket, gcloud also lists every
# bucket in the project to check ownership; with the default log bucket, it needs Viewer on the
# project to stream the log.
gcloud builds submit \
  --project "$GCP_PROJECT" \
  --gcs-source-staging-dir "gs://${GCP_PROJECT}_cloudbuild/source" \
  --gcs-log-dir "gs://${GCP_PROJECT}_cloudbuild/logs" \
  --tag "gcr.io/$GCP_PROJECT/task-converter:$(git rev-parse --short HEAD)" \
  --timeout 30m \
  .
