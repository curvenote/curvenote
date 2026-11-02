#!/bin/sh
# Keep accounts across restarts: import the last export if there is one, export again on stop.
# The export goes in a subdirectory: the CLI replaces the directory, and /data is a mount point.
set -eu

EXPORT=/data/export
IMPORT=''
if [ -f "$EXPORT/firebase-export-metadata.json" ]; then
  IMPORT="--import=$EXPORT"
fi

# exec so the CLI gets docker's SIGTERM and runs the export.
exec firebase emulators:start --only auth --project "${FIREBASE_PROJECT:-demo-curvenote}" \
  $IMPORT --export-on-exit="$EXPORT"
