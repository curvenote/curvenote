#!/bin/bash

# deploy.sh - Deploy task-converter to Google Cloud Run using .env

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

echo "Deploying task-converter to Cloud Run..."
echo "Project: $GCP_PROJECT"
echo "Region: ${GCP_REGION:-us-central1}"

gcloud run deploy task-converter \
  --project "$GCP_PROJECT" \
  --image "gcr.io/$GCP_PROJECT/task-converter:$(git rev-parse --short HEAD)" \
  --platform managed \
  --ingress internal \
  --memory 2G \
  --concurrency 1 \
  --min-instances 0 \
  --max-instances 10 \
  --region "${GCP_REGION:-us-central1}" \
  --no-allow-unauthenticated \
  ${GCP_RUNTIME_SERVICE_ACCOUNT:+--service-account "$GCP_RUNTIME_SERVICE_ACCOUNT"} \
  ${SCMS_ALLOWED_ORIGINS:+--update-env-vars "^|^SCMS_ALLOWED_ORIGINS=$SCMS_ALLOWED_ORIGINS"}

echo "Deployment complete!"
